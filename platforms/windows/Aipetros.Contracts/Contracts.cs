namespace Aipetros.Contracts;

// Shared playback contract, Windows side. Canonical time is INTEGER MILLISECONDS;
// seconds exist only at the host boundary.

public static class TimeContract
{
    public const long MsPerSecond = 1000;
    public const long MaxTimeMs = 24L * 60 * 60 * 1000;

    public static bool IsValidMs(long value) => value >= 0 && value <= MaxTimeMs;

    /// <summary>Boundary conversion: seconds → integer milliseconds (null when invalid).</summary>
    public static long? ToMs(double? seconds)
    {
        if (seconds is null || !double.IsFinite(seconds.Value) || seconds.Value <= 0) return null;
        var ms = (long)Math.Round(seconds.Value * MsPerSecond);
        return ms <= MaxTimeMs ? ms : null;
    }

    /// <summary>Boundary conversion: milliseconds → seconds.</summary>
    public static double ToSeconds(long ms) => IsValidMs(ms) ? ms / (double)MsPerSecond : 0;

    /// <summary>Only absolute http(s) sources are accepted.</summary>
    public static string? ParseSourceUrl(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        if (!Uri.TryCreate(raw, UriKind.Absolute, out var url)) return null;
        return url.Scheme is "http" or "https" ? url.ToString() : null;
    }
}

public record QueueEntry(
    string Id,
    string SourceId,
    string? WorkId = null,
    string? Title = null,
    string? Subtitle = null,
    string? Poster = null,
    long? StartAtMs = null);

public enum PlaybackStatus { Idle, Loading, Playing, Paused, Ended, Error }

public record PlaybackError(string Code, string Message);

public enum EngineEventKind { Loaded, Ticked, Playing, Paused, Ended, Failed }

public record EngineEvent(EngineEventKind Kind, long? DurationMs = null, long PositionMs = 0, string? Message = null);

public interface IEngineHandle
{
    long Generation { get; }
    event Action<EngineEvent>? OnEvent;
    void Prepare(string sourceUrl);
    void Play(Action<bool> onResult);
    void Pause();
    void SeekTo(long positionMs);
    void Release();
}

public interface IPositionStore
{
    void Save(QueueEntry entry, long positionMs, long? durationMs);
    (long PositionMs, long? DurationMs)? Load(string sourceId);
}

/// <summary>
/// The playback controller: the single authority for active playback, mirroring
/// the web and Android contracts. One active engine; playing only after the
/// engine confirms; stale callbacks rejected by generation; last seek wins.
/// </summary>
public sealed class PlaybackController
{
    private readonly Func<long, IEngineHandle> _factory;
    private readonly IPositionStore? _store;

    private IEngineHandle? _engine;
    private long _generation;
    private QueueEntry? _entry;
    private long? _pendingSeekMs;
    private bool _pendingPlay = true;
    private long _lastPersistedMs = -1;

    public PlaybackStatus Status { get; private set; } = PlaybackStatus.Idle;
    public long PositionMs { get; private set; }
    public long? DurationMs { get; private set; }
    public PlaybackError? Error { get; private set; }

    public event Action<PlaybackStatus>? OnChange;

    public PlaybackController(Func<long, IEngineHandle> factory, IPositionStore? store = null)
    {
        _factory = factory;
        _store = store;
    }

    public void Open(QueueEntry entry)
    {
        _engine?.Release();
        _generation += 1;
        _entry = entry;
        _pendingSeekMs = entry.StartAtMs is { } start && TimeContract.IsValidMs(start) ? start : null;
        _pendingPlay = true;
        _lastPersistedMs = -1;
        Status = PlaybackStatus.Loading;
        PositionMs = 0;
        DurationMs = null;
        Error = null;
        OnChange?.Invoke(Status);

        var handle = _factory(_generation);
        var sourceGeneration = _generation;
        handle.OnEvent += e => OnEngineEvent(e, sourceGeneration);
        _engine = handle;
        handle.Prepare(entry.SourceId);
    }

    private void OnEngineEvent(EngineEvent e, long fromGeneration)
    {
        if (fromGeneration != _generation) return; // stale callback
        switch (e.Kind)
        {
            case EngineEventKind.Loaded:
                DurationMs = e.DurationMs;
                var start = _pendingSeekMs;
                _pendingSeekMs = null;
                if (start is { } s && s > 0) _engine.SeekTo(s);
                if (_pendingPlay)
                {
                    _pendingPlay = false;
                    Play();
                }
                break;
            case EngineEventKind.Ticked:
                PositionMs = e.PositionMs;
                Persist();
                break;
            case EngineEventKind.Playing:
                Status = PlaybackStatus.Playing;
                Error = null;
                OnChange?.Invoke(Status);
                break;
            case EngineEventKind.Paused:
                Status = PlaybackStatus.Paused;
                OnChange?.Invoke(Status);
                Persist();
                break;
            case EngineEventKind.Ended:
                Status = PlaybackStatus.Ended;
                PositionMs = 0;
                OnChange?.Invoke(Status);
                Persist(0);
                break;
            case EngineEventKind.Failed:
                Status = PlaybackStatus.Error;
                Error = new PlaybackError("network", e.Message ?? "playback failed");
                _pendingPlay = false;
                OnChange?.Invoke(Status);
                break;
        }
    }

    public void Play()
    {
        if (_engine is null) return;
        _engine.Play(confirmed =>
        {
            if (!confirmed && Status != PlaybackStatus.Playing) Status = PlaybackStatus.Paused; // never fabricate
        });
    }

    public void Pause() => _engine?.Pause();

    /// <summary>Last pending seek wins while loading.</summary>
    public void SeekTo(long positionMs)
    {
        if (!TimeContract.IsValidMs(positionMs)) return;
        if (Status is PlaybackStatus.Loading or PlaybackStatus.Idle)
        {
            _pendingSeekMs = positionMs;
            PositionMs = positionMs;
            return;
        }
        _engine?.SeekTo(positionMs);
        PositionMs = positionMs;
        Persist(positionMs);
    }

    private void Persist(long? overrideMs = null)
    {
        if (_entry is null) return;
        var position = overrideMs ?? PositionMs;
        if (position / 1000 == _lastPersistedMs / 1000) return;
        _lastPersistedMs = position;
        _store?.Save(_entry, position, DurationMs);
    }
}
