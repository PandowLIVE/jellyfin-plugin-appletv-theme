using System.IO;
using System.Reflection;
using System.Text;
using Jellyfin.Plugin.AppleTVTheme.Configuration;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.AppleTVTheme.Api;

/// <summary>
/// Serves the self-hosted Apple TV CSS, companion JS, and public UI flags.
/// </summary>
[ApiController]
[Route("AppleTVTheme")]
public class AppleTVThemeController : ControllerBase
{
    private static readonly Assembly Assembly = typeof(AppleTVThemeController).Assembly;
    private static readonly string CssContent = LoadEmbeddedText("Jellyfin.Plugin.AppleTVTheme.Web.appletv-theme.css");
    private static readonly string JsContent = LoadEmbeddedText("Jellyfin.Plugin.AppleTVTheme.Web.appletv-theme.js");

    [AllowAnonymous]
    [HttpGet("theme.css")]
    [ResponseCache(Duration = 3600, Location = ResponseCacheLocation.Any)]
    public IActionResult GetCss()
    {
        var config = Plugin.Instance?.Configuration ?? new PluginConfiguration();
        if (!config.EnableTheme)
        {
            return Content("/* Apple TV Theme disabled in plugin configuration */\n", "text/css", Encoding.UTF8);
        }

        return Content(CssContent, "text/css", Encoding.UTF8);
    }

    [AllowAnonymous]
    [HttpGet("theme.js")]
    [ResponseCache(Duration = 3600, Location = ResponseCacheLocation.Any)]
    public IActionResult GetScript()
    {
        var config = Plugin.Instance?.Configuration ?? new PluginConfiguration();
        if (!config.EnableTheme)
        {
            return Content("/* Apple TV Theme disabled in plugin configuration */\n", "application/javascript", Encoding.UTF8);
        }

        return Content(JsContent, "application/javascript", Encoding.UTF8);
    }

    [AllowAnonymous]
    [HttpGet("config")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public IActionResult GetConfig()
    {
        var config = Plugin.Instance?.Configuration ?? new PluginConfiguration();
        return Ok(new
        {
            enableTheme = config.EnableTheme,
            enableMobileTabBar = config.EnableMobileTabBar,
            hideTechnicalBadges = config.HideTechnicalBadges,
            tvReducedBlur = config.TvReducedBlur
        });
    }

    private static string LoadEmbeddedText(string resourceName)
    {
        using var stream = Assembly.GetManifestResourceStream(resourceName);
        if (stream is null)
        {
            return string.Empty;
        }

        using var reader = new StreamReader(stream, Encoding.UTF8);
        return reader.ReadToEnd();
    }
}
