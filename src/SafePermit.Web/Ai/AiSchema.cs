using System.Text.Json.Nodes;

namespace SafePermit.Web.Ai;

/// <summary>The three schema flavours the vendors' structured-output features accept (as documented on 2026-11-07, see docs/ai/PROVIDER-CONTRACTS.md).</summary>
public enum AiSchemaDialect
{
    /// <summary>JSON Schema with nullable fields as type arrays ("type": ["string","null"]). OpenAI strict structured outputs and Gemini's responseJsonSchema.</summary>
    Standard,
    /// <summary>Nullable fields as anyOf [{type}, {type: null}]. Anthropic documents anyOf and null types but does not document type arrays.</summary>
    AnyOfNullable,
    /// <summary>Gemini's legacy responseSchema: an OpenAPI subset with upper-case types, "nullable": true and no additionalProperties or integer enums.</summary>
    GeminiOpenApi,
}

public static class AiSchema
{
    /// <summary>A fresh copy of the answer schema in the requested dialect. All three describe exactly the same answer; the server validates the answer itself regardless.</summary>
    public static JsonNode For(AiSchemaDialect dialect)
    {
        var node = JsonNode.Parse(AiPrompt.JsonSchema)!;
        if (dialect != AiSchemaDialect.Standard) Walk(node, dialect);
        return node;
    }

    private static void Walk(JsonNode? node, AiSchemaDialect dialect)
    {
        switch (node)
        {
            case JsonObject o:
                if (o["type"] is JsonArray types)
                {
                    var names = types.Select(t => t!.GetValue<string>()).ToList();
                    var nullable = names.Remove("null");
                    var main = names.Single();
                    if (dialect == AiSchemaDialect.AnyOfNullable)
                    {
                        o.Remove("type");
                        o["anyOf"] = new JsonArray(new JsonObject { ["type"] = main }, new JsonObject { ["type"] = "null" });
                    }
                    else
                    {
                        o["type"] = main.ToUpperInvariant();
                        if (nullable) o["nullable"] = true;
                    }
                }
                else if (dialect == AiSchemaDialect.GeminiOpenApi && o["type"] is JsonValue single) o["type"] = single.GetValue<string>().ToUpperInvariant();
                if (dialect == AiSchemaDialect.GeminiOpenApi)
                {
                    o.Remove("additionalProperties");
                    if (o["type"]?.GetValue<string>() == "INTEGER") o.Remove("enum");
                }
                foreach (var child in o.Select(p => p.Value).ToList()) Walk(child, dialect);
                break;
            case JsonArray a:
                foreach (var child in a.ToList()) Walk(child, dialect);
                break;
        }
    }
}
