using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.Loader;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using MediaBrowser.Common.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.AppleTVTheme.Services;

public class TransformPayload
{
    [JsonPropertyName("contents")]
    public string? Contents { get; set; }
}

/// <summary>
/// Injects Apple TV Theme CSS and companion script into jellyfin-web's index.html.
/// Uses the File Transformation plugin when available, with index.html fallback.
/// </summary>
public sealed class ThemeInjector : IHostedService
{
    private static readonly string AssetVersion = typeof(ThemeInjector).Assembly.GetName().Version?.ToString() ?? "1";
    private static readonly string CssTag = $"<link plugin=\"AppleTVTheme\" id=\"appletv-theme-css\" rel=\"stylesheet\" href=\"../AppleTVTheme/theme.css?v={AssetVersion}\" />";
    private static readonly string ScriptTag = $"<script plugin=\"AppleTVTheme\" defer src=\"../AppleTVTheme/theme.js?v={AssetVersion}\"></script>";
    private static readonly Regex ExistingCssTag = new("<link plugin=\"AppleTVTheme\"[^>]*>", RegexOptions.Compiled);
    private static readonly Regex ExistingScriptTag = new("<script plugin=\"AppleTVTheme\"[^>]*></script>", RegexOptions.Compiled);
    private static readonly Guid TransformationId = Guid.Parse("7e3a92b4-41d5-48c2-9f63-0d1c8b5e2a44");

    private readonly IApplicationPaths _paths;
    private readonly ILogger<ThemeInjector> _logger;

    public ThemeInjector(IApplicationPaths paths, ILogger<ThemeInjector> logger)
    {
        _paths = paths;
        _logger = logger;
    }

    public Task StartAsync(CancellationToken cancellationToken)
    {
        var config = Plugin.Instance?.Configuration;
        if (config is { EnableTheme: false })
        {
            RemoveFromIndexHtml(_paths.WebPath, _logger);
            _logger.LogInformation("Apple TV Theme: disabled in configuration");
            return Task.CompletedTask;
        }

        if (TryRegisterFileTransformation())
        {
            RemoveFromIndexHtml(_paths.WebPath, _logger);
            _logger.LogInformation("Apple TV Theme: registered through File Transformation plugin");
            return Task.CompletedTask;
        }

        PatchIndexHtml();
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    public static string TransformIndex(TransformPayload payload) => Inject(payload.Contents ?? string.Empty);

    public static void RemoveFromIndexHtml(string? webPath, ILogger? logger)
    {
        try
        {
            var index = string.IsNullOrEmpty(webPath) ? null : Path.Combine(webPath, "index.html");
            if (index is null || !File.Exists(index))
            {
                return;
            }

            var html = File.ReadAllText(index);
            var cleaned = ExistingCssTag.Replace(html, string.Empty);
            cleaned = ExistingScriptTag.Replace(cleaned, string.Empty);
            if (!string.Equals(html, cleaned, StringComparison.Ordinal))
            {
                File.WriteAllText(index, cleaned);
            }
        }
        catch (Exception ex)
        {
            logger?.LogDebug(ex, "Apple TV Theme: could not clean index.html");
        }
    }

    public static string Inject(string html)
    {
        html = ExistingCssTag.Replace(html, string.Empty);
        html = ExistingScriptTag.Replace(html, string.Empty);

        var headEnd = html.LastIndexOf("</head>", StringComparison.OrdinalIgnoreCase);
        html = headEnd < 0 ? html + CssTag : html.Insert(headEnd, CssTag);

        var bodyEnd = html.LastIndexOf("</body>", StringComparison.OrdinalIgnoreCase);
        html = bodyEnd < 0 ? html + ScriptTag : html.Insert(bodyEnd, ScriptTag);

        return html;
    }

    private bool TryRegisterFileTransformation()
    {
        try
        {
            var ftAssembly = AssemblyLoadContext.All
                .SelectMany(c => c.Assemblies)
                .FirstOrDefault(a => a.FullName?.Contains(".FileTransformation", StringComparison.Ordinal) ?? false);
            var pluginInterface = ftAssembly?.GetType("Jellyfin.Plugin.FileTransformation.PluginInterface");
            var register = pluginInterface?.GetMethod("RegisterTransformation", BindingFlags.Public | BindingFlags.Static);
            if (register is null)
            {
                return false;
            }

            var jObjectType = register.GetParameters().FirstOrDefault()?.ParameterType;
            var parse = jObjectType?.GetMethod("Parse", BindingFlags.Public | BindingFlags.Static, new[] { typeof(string) });
            if (parse is null)
            {
                return false;
            }

            var json = JsonSerializer.Serialize(new
            {
                id = TransformationId.ToString(),
                fileNamePattern = "index.html$",
                callbackAssembly = GetType().Assembly.FullName,
                callbackClass = typeof(ThemeInjector).FullName,
                callbackMethod = nameof(TransformIndex)
            });

            register.Invoke(null, new[] { parse.Invoke(null, new object[] { json }) });
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Apple TV Theme: File Transformation registration failed; falling back to index.html");
            return false;
        }
    }

    private void PatchIndexHtml()
    {
        var webPath = _paths.WebPath;
        var index = string.IsNullOrEmpty(webPath) ? null : Path.Combine(webPath, "index.html");
        if (index is null || !File.Exists(index))
        {
            _logger.LogWarning("Apple TV Theme: jellyfin-web index.html not found at {Path}", index);
            return;
        }

        try
        {
            var html = File.ReadAllText(index);
            var patched = Inject(html);
            if (!string.Equals(html, patched, StringComparison.Ordinal))
            {
                File.WriteAllText(index, patched);
            }
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or IOException)
        {
            _logger.LogWarning("Apple TV Theme: cannot write {Path} ({Message}); HTTP middleware will inject dynamically.", index, ex.Message);
        }
    }
}
