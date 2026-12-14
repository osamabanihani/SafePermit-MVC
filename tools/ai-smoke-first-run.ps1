<#
  First real-provider smoke test for SafePermit AI. PREPARED, NOT RUN.

  Without -Live it sends NOTHING: it prints the checklist and runs the smoke command without --live, which refuses.
  With -Live it makes exactly ONE real request with the built-in synthetic scenario (SMOKE-FIRE-EXTINGUISHER-LABEL), no retries,
  but only after you confirm, one by one, that credentials, the spending limit and the vendor data terms are in place,
  and type the approval phrase. The key is typed at a hidden prompt, lives only in this process's environment, is never written
  to a file or to the command line, and is removed when the script ends.

  Examples (PowerShell, from the repository root):
    ./tools/ai-smoke-first-run.ps1 -Vendor openai -Model <exact model id> -InputPerMillion <usd> -OutputPerMillion <usd>           # dry run
    ./tools/ai-smoke-first-run.ps1 -Vendor openai -Model <exact model id> -InputPerMillion <usd> -OutputPerMillion <usd> -Live     # ONE real request
#>
param(
    [ValidateSet('openai', 'anthropic', 'gemini')][string]$Vendor = 'openai',
    [Parameter(Mandatory = $true)][string]$Model,
    [Parameter(Mandatory = $true)][decimal]$InputPerMillion,
    [Parameter(Mandatory = $true)][decimal]$OutputPerMillion,
    [int]$MaxOutputTokens = 4000,
    [decimal]$MaxUsd = 0.05,
    [switch]$Live
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$project = Join-Path $repo 'src/SafePermit.Web'
$recordDir = Join-Path $repo 'tests/SafePermit.Web.Tests/Fixtures/ai'
$vendorKey = @{ openai = 'OpenAI'; anthropic = 'Anthropic'; gemini = 'Gemini' }[$Vendor]

if ($Model -match 'latest') { throw "Use an exact pinned model id, not a 'latest' alias." }

Write-Host "Smoke test plan: vendor=$Vendor model=$Model prices=$InputPerMillion/$OutputPerMillion USD per million tokens, output cap $MaxOutputTokens tokens."
$worst = [math]::Round([double]$OutputPerMillion * $MaxOutputTokens / 1000000 + [double]$InputPerMillion * 3000 / 1000000, 4)
Write-Host "Worst case for the one request is about $worst USD (limit for this run: $MaxUsd USD)."
if ([decimal]$worst -ge $MaxUsd) { throw "Expected worst-case cost $worst USD is not below the $MaxUsd USD limit. Lower -MaxOutputTokens or choose a cheaper model." }

if (-not $Live) {
    Write-Host "DRY RUN: nothing will be sent. Running the smoke command without --live (it must refuse)."
    & dotnet run --project $project -c Release -- --ai-smoke --provider $Vendor
    Write-Host "Exit code above should be 3 (refused before any request). Add -Live only after you approve a real request."
    exit 0
}

Write-Host ""
Write-Host "You are about to send ONE REAL request to $Vendor. Answer each line with the word yes."
$questions = @(
    "I created a NEW test-only key for this purpose (not a production key)",
    "A hard spending limit or small prepaid balance is set on that account/project",
    "I have read $Vendor's current data-handling terms and accept them for invented, non-sensitive test text",
    "I understand the request text is fixed and synthetic, and the answer is stored as a fixture only if I read it first")
if ($Vendor -eq 'gemini') {
    $questions = @(
        "This key belongs to a project that is on the FREE tier (AI Studio shows no billing account linked), so this request is free",
        "I understand free-tier content may be used by Google to improve its products, and only invented, non-sensitive text is sent",
        "I understand the request text is fixed and synthetic, and the answer is stored as a fixture only if I read it first")
}
foreach ($q in $questions) {
    $answer = (Read-Host $q); if (($answer -replace '[^A-Za-z]', '') -ne 'yes') { Write-Host "Not confirmed. Nothing was sent."; exit 3 }
}
$phrase = (Read-Host "Type exactly: I APPROVE ONE REAL REQUEST"); if (($phrase.Trim() -replace '\s+', ' ') -cne 'I APPROVE ONE REAL REQUEST') { Write-Host "Not approved. Nothing was sent."; exit 3 }

$secure = Read-Host "Paste the $Vendor test key (hidden)" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    Set-Item "Env:Ai__${vendorKey}__ApiKey" ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr))
    Set-Item "Env:Ai__${vendorKey}__Model" $Model
    Set-Item "Env:Ai__${vendorKey}__InputPerMillion" "$InputPerMillion"
    Set-Item "Env:Ai__${vendorKey}__OutputPerMillion" "$OutputPerMillion"
    $env:Ai__MaxOutputTokens = "$MaxOutputTokens"
    # Ai:Enabled and Ai:EvaluationReference are deliberately NOT set: the application itself stays off.

    if ($Vendor -eq 'openai') {
        # Free, non-billable lookup: confirms the key works and the model id exists for this project. Sends the key only in a header.
        try {
            $info = Invoke-RestMethod -Uri ("https://api.openai.com/v1/models/" + [uri]::EscapeDataString($Model)) -Headers @{ Authorization = "Bearer " + $env:Ai__OpenAI__ApiKey } -Method Get
            Write-Host "Model check: '$($info.id)' is available to this key. (No tokens used.)"
        }
        catch {
            $status = $null; if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
            Write-Host "Model check failed (HTTP $status). Nothing was sent to the model."
            if ($status -eq 404) {
                try {
                    $all = Invoke-RestMethod -Uri "https://api.openai.com/v1/models" -Headers @{ Authorization = "Bearer " + $env:Ai__OpenAI__ApiKey } -Method Get
                    Write-Host "Models this key can see that start with gpt-: " ($all.data.id | Where-Object { $_ -like 'gpt-*' } | Sort-Object | Select-Object -First 40) -Separator "`n  "
                } catch { Write-Host "Could not list models." }
            }
            exit 3
        }
    }

    if ($Vendor -eq 'gemini') {
        # Free, non-billable metadata lookups: confirm the key works, the model exists for this key and supports generateContent. No tokens are used.
        $hdr = @{ 'x-goog-api-key' = $env:Ai__Gemini__ApiKey }
        try {
            $all = @()
            $uri = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200"
            do {
                $page = Invoke-RestMethod -Uri $uri -Headers $hdr -Method Get
                $all += $page.models
                $uri = if ($page.nextPageToken) { "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&pageToken=" + [uri]::EscapeDataString($page.nextPageToken) } else { $null }
            } while ($uri)
        }
        catch {
            $status = $null; if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
            Write-Host "Model listing failed (HTTP $status). Nothing was sent to a model."
            exit 3
        }
        $usable = $all | Where-Object { $_.supportedGenerationMethods -contains 'generateContent' -and $_.name -like 'models/gemini-*' } | ForEach-Object { $_.name -replace '^models/', '' } | Sort-Object
        Write-Host "Gemini models this key can use with generateContent:"
        $usable | ForEach-Object { Write-Host "  $_" }
        if ($usable -notcontains $Model) { Write-Host "Model '$Model' is not in that list. Nothing was sent to a model."; exit 3 }
        Write-Host "Model check: '$Model' is available and supports generateContent. (No tokens used.)"
    }

    # The smoke command checks its own configuration (key and model present) and refuses before any request if something is missing.
    New-Item -ItemType Directory -Force $recordDir | Out-Null
    & dotnet run --project $project -c Release -- --ai-smoke --provider $Vendor --live --record-dir $recordDir
    $code = $LASTEXITCODE
    Write-Host "Smoke exit code: $code  (0 ok, 3 refused, 4 request failed, 5 answer invalid)."
    Write-Host "READ the recorded file under $recordDir before committing it. Then revoke or delete the test key at the vendor."
    exit $code
}
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    foreach ($n in "Ai__${vendorKey}__ApiKey", "Ai__${vendorKey}__Model", "Ai__${vendorKey}__InputPerMillion", "Ai__${vendorKey}__OutputPerMillion", 'Ai__MaxOutputTokens') {
        Remove-Item "Env:$n" -ErrorAction SilentlyContinue
    }
}
