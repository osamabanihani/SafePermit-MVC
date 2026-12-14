using Microsoft.AspNetCore.Html;

namespace SafePermit.Web.Models;

/// <summary>Presentation metadata only. Business records still come from the existing authenticated APIs.</summary>
public sealed record PageViewModel(PageDefinition Page)
{
    public IHtmlContent HtmlAttributes => Attributes(("lang", Page.Language), ("dir", Page.Direction), ("data-theme", Page.Theme));
    public IHtmlContent BodyAttributes => Attributes(("class", Page.BodyClass), ("data-owner-view", Page.OwnerView), ("data-reports-scope", Page.ReportsScope));

    private static IHtmlContent Attributes(params (string Name, string? Value)[] attributes)
    {
        var html = new HtmlContentBuilder();
        foreach (var (name, value) in attributes)
        {
            if (value is null) continue;
            html.AppendHtml(name + "=\"").Append(value).AppendHtml("\" ");
        }
        return html;
    }
}

public sealed record PageDefinition(
    string Key, string Route, string Alias, string ViewPath,
    string Language, string? Direction, string? Theme,
    string? BodyClass, string? OwnerView, string? ReportsScope);
