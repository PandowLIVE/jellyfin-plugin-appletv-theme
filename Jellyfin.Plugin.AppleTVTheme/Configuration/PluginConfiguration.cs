using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.AppleTVTheme.Configuration;

public class PluginConfiguration : BasePluginConfiguration
{
    /// <summary>Gets or sets a value indicating whether the Apple TV theme assets are injected into jellyfin-web.</summary>
    public bool EnableTheme { get; set; } = true;

    /// <summary>Gets or sets a value indicating whether the floating bottom tab bar is rendered on mobile layouts.</summary>
    public bool EnableMobileTabBar { get; set; } = true;

    /// <summary>Gets or sets a value indicating whether technical card/detail badges (resolution, codec, HDR, flags) are hidden.</summary>
    public bool HideTechnicalBadges { get; set; } = true;

    /// <summary>Gets or sets a value indicating whether heavy backdrop-filter blurs are reduced on TV layouts for smoother FPS.</summary>
    public bool TvReducedBlur { get; set; } = true;
}
