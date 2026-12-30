using System.Diagnostics;
using System.Text.Json;
using Acornima.Ast;
using Jint;

namespace EngineCheck;

internal sealed record Measurement(string Result, long Bytes, TimeSpan Duration);

internal sealed class PluginEngine
{
    private const int MaxStatements = 5_000_000;
    private const int MaxRecursionDepth = 256;

    private static readonly Prepared<Script> Lockdown = Engine.PrepareScript(
        """
        Math.random = function () { throw new Error('Math.random is not available in a plugin, use host.dice.'); };
        Object.defineProperty(globalThis, 'Date', { value: undefined, writable: false, configurable: false });
        """);

    private readonly Prepared<Script>[] _scripts;
    private readonly string _pluginId;
    private readonly Dictionary<string, JsonElement> _entries;

    public PluginEngine(string pluginDirectory, string hostScriptDirectory, string samplePack)
    {
        var dist = Path.Combine(pluginDirectory, "dist");
        var manifest = File.ReadAllText(Path.Combine(dist, "manifest.json"));
        var source = File.ReadAllText(Path.Combine(dist, "system.js"));

        _pluginId = ReadJson(manifest).GetProperty("id").GetString()!;
        _entries = Directory.EnumerateDirectories(Path.Combine(dist, "compendium"))
            .Append(samplePack)
            .SelectMany(pack => ReadJson(File.ReadAllText(Path.Combine(pack, "pack.json"))).GetProperty("entries").EnumerateArray())
            .ToDictionary(entry => entry.GetProperty("id").GetString()!);
        _scripts =
        [
            Engine.PrepareScript(File.ReadAllText(Path.Combine(hostScriptDirectory, "primitives.js"))),
            Engine.PrepareScript(File.ReadAllText(Path.Combine(hostScriptDirectory, "shim-v1.js"))),
            Lockdown,
            Engine.PrepareScript($"__register({manifest}, function (definePlugin, host, Math, Date) {{\n{source}\n}});"),
        ];
    }

    public Measurement Call(string operation, string input, int seed = 0, string locale = "en")
    {
        var engine = new Engine(options => options.MaxStatements(MaxStatements).LimitRecursion(MaxRecursionDepth));
        // Why: the server also makes a new string for each entry that the plugin reads, and it counts towards the limit.
        engine.SetValue("__hostGetEntry", new Func<string, string?>(
            id => _entries.TryGetValue(id, out var entry) ? entry.GetRawText() : null));
        foreach (var script in _scripts)
        {
            engine.Execute(script);
        }

        var started = Stopwatch.GetTimestamp();
        var before = GC.GetAllocatedBytesForCurrentThread();
        var result = engine.Invoke("__dispatch", _pluginId, operation, input, seed, locale);
        var bytes = GC.GetAllocatedBytesForCurrentThread() - before;
        return new Measurement(result.AsString(), bytes, Stopwatch.GetElapsedTime(started));
    }

    private static JsonElement ReadJson(string json)
    {
        using var document = JsonDocument.Parse(json);
        return document.RootElement.Clone();
    }
}
