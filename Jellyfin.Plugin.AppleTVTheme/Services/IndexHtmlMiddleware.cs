using System;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;

namespace Jellyfin.Plugin.AppleTVTheme.Services;

/// <summary>
/// Ensures jellyfin-web's index.html receives the Apple TV Theme CSS &amp; JS tags on every GET request
/// (handles read-only web directories and survives Jellyfin server upgrades).
/// </summary>
public sealed class IndexHtmlStartupFilter : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next)
    {
        return app =>
        {
            app.Use(InjectAsync);
            next(app);
        };
    }

    private static bool IsIndexRequest(PathString path)
    {
        var p = path.Value ?? string.Empty;
        return p.EndsWith("/web/index.html", StringComparison.OrdinalIgnoreCase)
            || p.EndsWith("/web/", StringComparison.OrdinalIgnoreCase)
            || p.EndsWith("/web", StringComparison.OrdinalIgnoreCase);
    }

    private static async Task InjectAsync(HttpContext context, Func<Task> next)
    {
        var config = Plugin.Instance?.Configuration;
        if (!HttpMethods.IsGet(context.Request.Method)
            || !IsIndexRequest(context.Request.Path)
            || config?.EnableTheme == false)
        {
            await next().ConfigureAwait(false);
            return;
        }

        context.Request.Headers.Remove("Accept-Encoding");
        context.Request.Headers.Remove("If-None-Match");
        context.Request.Headers.Remove("If-Modified-Since");

        var original = context.Response.Body;
        await using var buffer = new MemoryStream();
        context.Response.Body = buffer;
        try
        {
            await next().ConfigureAwait(false);
        }
        finally
        {
            context.Response.Body = original;
        }

        var contentType = context.Response.ContentType ?? string.Empty;
        if (context.Response.StatusCode == StatusCodes.Status200OK
            && contentType.Contains("text/html", StringComparison.OrdinalIgnoreCase))
        {
            var text = Encoding.UTF8.GetString(buffer.ToArray());
            var rewritten = ThemeInjector.Inject(text);
            var bytes = Encoding.UTF8.GetBytes(rewritten);
            context.Response.Headers.Remove("ETag");
            context.Response.Headers.Remove("Last-Modified");
            context.Response.Headers.CacheControl = "no-cache";
            context.Response.ContentLength = bytes.Length;
            await original.WriteAsync(bytes).ConfigureAwait(false);
            return;
        }

        buffer.Position = 0;
        await buffer.CopyToAsync(original).ConfigureAwait(false);
    }
}
