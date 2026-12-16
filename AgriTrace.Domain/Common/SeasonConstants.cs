namespace AgriTrace.Domain.Common;

public static class SeasonStatuses
{
    public const string Planned = "PLANNED";
    public const string Growing = "GROWING";
    public const string Harvested = "HARVESTED";
    public const string Closed = "CLOSED";
    public const string Cancelled = "CANCELLED";

    public static readonly string[] All = { Planned, Growing, Harvested, Closed, Cancelled };
}

public static class SeasonActivityTypes
{
    public const string LandPrep = "LAND_PREP";
    public const string Sowing = "SOWING";
    public const string Watering = "WATERING";
    public const string Fertilizing = "FERTILIZING";
    public const string PestControl = "PEST_CONTROL";
    public const string Weeding = "WEEDING";
    public const string Harvesting = "HARVESTING";
    public const string Other = "OTHER";

    public static readonly string[] All = { LandPrep, Sowing, Watering, Fertilizing, PestControl, Weeding, Harvesting, Other };
}
