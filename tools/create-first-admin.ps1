<#
  Creates the first company Admin (default) or, with -PlatformOwner, the separate Platform Owner, with a password you type at a hidden prompt.

  Why it exists: the installer's own hidden prompt reads single key presses, which some terminals (the embedded terminal of an editor, for example) deliver differently from a real console, so a correct password
  can arrive altered. Here the password is read with PowerShell's secure prompt, checked, and handed to the installer through the documented SAFEPERMIT_FIRST_ADMIN_PASSWORD environment variable for this one
  process only. Nothing is written to a file, a log or the command line, and the variable is removed afterwards. The script shows COUNTS only (length, capital letters, digits), never the characters.

  Run it in a normal PowerShell window from the repository root:
      powershell.exe -ExecutionPolicy Bypass -File .\tools\create-first-admin.ps1
      powershell.exe -ExecutionPolicy Bypass -File .\tools\create-first-admin.ps1 -PlatformOwner   (a different account: different e-mail, different password)
  The installer then asks for the e-mail and full name (not secret). The environment variable used is SAFEPERMIT_FIRST_ADMIN_PASSWORD, or SAFEPERMIT_PLATFORM_OWNER_PASSWORD with -PlatformOwner.
#>
param([switch]$Build, [switch]$PlatformOwner)
$ErrorActionPreference = 'Stop'
$project = Join-Path (Split-Path -Parent $PSScriptRoot) 'src/SafePermit.Web'

function Read-Secret([string]$prompt) {
    $secure = Read-Host $prompt -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

$who = if ($PlatformOwner) { 'Platform Owner' } else { 'administrator' }
$variable = if ($PlatformOwner) { 'SAFEPERMIT_PLATFORM_OWNER_PASSWORD' } else { 'SAFEPERMIT_FIRST_ADMIN_PASSWORD' }
$command = if ($PlatformOwner) { '--create-platform-owner' } else { '--create-first-admin' }
$first = Read-Secret "New $who password (8-128 characters, a capital letter A-Z and a digit)"
$second = Read-Secret 'Repeat the password'
try {
    if ($first -cne $second) { Write-Host 'The two entries are different. Nothing was created. Run the script again.'; exit 1 }
    $chars = $first.ToCharArray()
    $upper = @($chars | Where-Object { $_ -cmatch '[A-Z]' }).Count
    $digits = @($chars | Where-Object { $_ -cmatch '[0-9]' }).Count
    $nonAscii = @($chars | Where-Object { [int]$_ -gt 127 }).Count
    Write-Host "Received: $($chars.Length) characters, $upper capital letter(s) A-Z, $digits digit(s), $nonAscii non-English character(s). (Counts only; the password is not shown.)"
    if ($nonAscii -gt 0) { Write-Host 'The password contains non-English characters: check the keyboard language (it should be English) and try again. Nothing was created.'; exit 1 }
    if ($chars.Length -lt 8 -or $chars.Length -gt 128) { Write-Host 'The password must have 8 to 128 characters. Nothing was created.'; exit 1 }
    if ($upper -lt 1) { Write-Host 'The password has no capital letter A-Z. Nothing was created.'; exit 1 }
    if ($digits -lt 1) { Write-Host 'The password has no digit. Nothing was created.'; exit 1 }

    Set-Item "Env:$variable" $first
    $runArgs = @('run', '--project', $project)
    if (-not $Build) { $runArgs += '--no-build' }
    $runArgs += @('--', $command)
    & dotnet @runArgs
    exit $LASTEXITCODE
}
finally {
    Remove-Item "Env:$variable" -ErrorAction SilentlyContinue
    $first = $null; $second = $null
}
