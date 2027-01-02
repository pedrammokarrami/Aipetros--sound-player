using Aipetros.Contracts;
using Xunit;

public class TimeContractTests
{
    [Fact]
    public void MillisecondValidationRejectsGarbage()
    {
        Assert.True(TimeContract.IsValidMs(0));
        Assert.True(TimeContract.IsValidMs(42_000));
        Assert.False(TimeContract.IsValidMs(-1));
        Assert.False(TimeContract.IsValidMs(TimeContract.MaxTimeMs + 1));
    }

    [Fact]
    public void SecondsToMsOnlyAtTheBoundary()
    {
        Assert.Equal(42_000, TimeContract.ToMs(42.0));
        Assert.Equal(1_235, TimeContract.ToMs(1.2345));
        Assert.Null(TimeContract.ToMs(-5.0));
        Assert.Null(TimeContract.ToMs(double.NaN));
        Assert.Null(TimeContract.ToMs(null));
        Assert.Equal(42.0, TimeContract.ToSeconds(42_000));
        Assert.Equal(0.0, TimeContract.ToSeconds(-1));
    }

    [Fact]
    public void OnlyHttpSourcesAreAccepted()
    {
        Assert.Equal("https://host/a.mp3", TimeContract.ParseSourceUrl("https://host/a.mp3"));
        Assert.Null(TimeContract.ParseSourceUrl("javascript:alert(1)"));
        Assert.Null(TimeContract.ParseSourceUrl("file:///etc/hosts"));
        Assert.Null(TimeContract.ParseSourceUrl("/relative.mp3"));
        Assert.Null(TimeContract.ParseSourceUrl(null));
    }
}

internal sealed class FakeEngine : IEngineHandle
{
    public FakeEngine(long generation) => Generation = generation;

    public long Generation { get; }
    public event Action<EngineEvent>? OnEvent;
    public string? Prepared { get; private set; }
    public long? SeekedTo { get; private set; }
    public bool Released { get; private set; }
    public bool PlayResult { get; set; } = true;

    public void Prepare(string sourceUrl) => Prepared = sourceUrl;
    public void Play(Action<bool> onResult) => onResult(PlayResult);
    public void Pause() { }
    public void SeekTo(long positionMs) => SeekedTo = positionMs;
    public void Release() => Released = true;
}

public class PlaybackControllerTests
{
    private readonly List<FakeEngine> _engines = new();

    private PlaybackController Make() => new(generation =>
    {
        var engine = new FakeEngine(generation);
        _engines.Add(engine);
        return engine;
    });

    private static QueueEntry Entry(string source = "https://host/a.mp3", long? startAtMs = null) =>
        new("w", source, StartAtMs: startAtMs);

    [Fact]
    public void PlayingIsOnlyReportedAfterEngineConfirms()
    {
        var controller = Make();
        controller.Open(Entry());
        Assert.Equal(PlaybackStatus.Loading, controller.Status);
        _engines[0].OnEvent?.Invoke(new EngineEvent(EngineEventKind.Loaded, DurationMs: 180_000));
        _engines[0].OnEvent?.Invoke(new EngineEvent(EngineEventKind.Playing));
        Assert.Equal(PlaybackStatus.Playing, controller.Status);
    }

    [Fact]
    public void StaleCallbacksFromAnOldEngineAreRejected()
    {
        var controller = Make();
        controller.Open(Entry("https://host/one.mp3"));
        controller.Open(Entry("https://host/two.mp3"));
        Assert.True(_engines[0].Released);
        _engines[0].OnEvent?.Invoke(new EngineEvent(EngineEventKind.Playing));
        _engines[0].OnEvent?.Invoke(new EngineEvent(EngineEventKind.Ticked, PositionMs: 9999));
        Assert.Equal(PlaybackStatus.Loading, controller.Status);
        Assert.Equal(0, controller.PositionMs);
    }

    [Fact]
    public void LastPendingSeekWins()
    {
        var controller = Make();
        controller.Open(Entry(startAtMs: 5_000));
        controller.SeekTo(90_000);
        _engines[0].OnEvent?.Invoke(new EngineEvent(EngineEventKind.Loaded, DurationMs: 180_000));
        Assert.Equal(90_000, _engines[0].SeekedTo);
    }

    [Fact]
    public void NaturalEndResetsPosition()
    {
        var controller = Make();
        controller.Open(Entry());
        _engines[0].OnEvent?.Invoke(new EngineEvent(EngineEventKind.Ended));
        Assert.Equal(PlaybackStatus.Ended, controller.Status);
        Assert.Equal(0, controller.PositionMs);
    }
}
