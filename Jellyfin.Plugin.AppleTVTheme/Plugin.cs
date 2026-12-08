using System;
using System.Collections.Generic;
using Jellyfin.Plugin.AppleTVTheme.Configuration;
using Jellyfin.Plugin.AppleTVTheme.Services;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyfin.Plugin.AppleTVTheme;

/// <summary>
/// Self-hosted Apple TV (tvOS / Liquid Glass) UI theme plugin for Jellyfin Web.
/// </summary>
public class Plugin : BasePlugin<PluginConfiguration>, IHasWebPages
{
    private readonly IApplicationPaths _paths;

    public Plugin(IApplicationPaths applicationPaths, IXmlSerializer xmlSerializer)
        : base(applicationPaths, xmlSerializer)
    {
        _paths = applicationPaths;
        Instance = this;
    }

    public static Plugin? Instance { get; private set; }

    public override string Name => "Apple TV Theme";

    public override Guid Id => Guid.Parse("a7e4f2c1-8d3b-4c5e-9a1f-6b2e8d4c7f01");

    public override string Description => "Native Apple TV (tvOS / Liquid Glass) UI theme across Desktop, Mobile, and TV layouts.";

    public IEnumerable<PluginPageInfo> GetPages()
    {
        return new[]
        {
            new PluginPageInfo
            {
                Name = "AppleTVTheme",
                EmbeddedResourcePath = GetType().Namespace + ".Configuration.configPage.html"
            }
        };
    }

    public override void OnUninstalling()
    {
        ThemeInjector.RemoveFromIndexHtml(_paths.WebPath, null);
        base.OnUninstalling();
    }
}
