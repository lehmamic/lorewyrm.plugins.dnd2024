using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.CompilerServices;
using System.Text.Json;
using EngineCheck;

const double limit = 16;
const int shownFailures = 20;
string[] stepOperations = ["validateStep", "options"];
string[] limitedOperations = [.. stepOperations, "holding", "crafting", "hazard", "deriveStats"];

var root = Path.GetFullPath(Path.Combine(SourceDirectory(), "../.."));
var pluginDirectory = Path.GetFullPath(args.FirstOrDefault() ?? root);
var plugin = new PluginEngine(
    pluginDirectory,
    Path.Combine(root, "node_modules/@lorewyrm/plugin-api/host"),
    Path.Combine(root, "fixtures/content-packs/dnd-2024-bastions"));

var offered = File.ReadLines(Path.Combine(root, "tools/engine/obj/offered.ndjson")).ToList();
var played = File.ReadLines(Path.Combine(root, "tools/engine/obj/requests.ndjson")).Select(ReadPlayed).ToList();
var golden = ReadGolden(Path.Combine(pluginDirectory, "dist/golden.json"));
var unmeasured = ReadSteps(Path.Combine(pluginDirectory, "dist/pack.json"))
    .Except(played.Select(request => request.Group))
    .Concat(golden.Count == 0 ? ["golden cases of the steps"] : [])
    .ToList();
if (unmeasured.Count > 0)
{
    Console.Error.WriteLine($"Nothing to measure for: {string.Join(", ", unmeasured)}.");
    return 1;
}

var started = Stopwatch.GetTimestamp();
var outcomes = new ConcurrentBag<Outcome>();
Parallel.ForEach(
    Partitioner.Create(played.Concat(golden), EnumerablePartitionerOptions.NoBuffering),
    request => outcomes.Add(Measure(request)));
var elapsed = Stopwatch.GetElapsedTime(started);

Console.WriteLine($"{"Step",-28}{"Calls",7}{"Max MB",9}{"Max ms",9}  Dearest call");
foreach (var group in outcomes.GroupBy(outcome => outcome.Request.Group).OrderBy(group => group.Key, StringComparer.Ordinal))
{
    var dearest = group.MaxBy(outcome => outcome.Megabytes)!;
    var note = group.First().Request.Limit is null ? " (no limit)" : "";
    Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
        $"{group.Key,-28}{group.Count(),7}{dearest.Megabytes,9:F1}{group.Max(outcome => outcome.Milliseconds),9:F0}  {dearest.Request.Name}{note}"));
}

Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
    $"Measured {outcomes.Count} calls of {pluginDirectory} in {elapsed.TotalSeconds:F1} s."));

var failures = outcomes.Where(outcome => outcome.Problem is not null).OrderByDescending(outcome => outcome.Megabytes).ToList();
if (failures.Count == 0)
{
    Console.WriteLine($"Every step stays within {limit} MB, except the listed calls within their own limit.");
    return 0;
}

Console.Error.WriteLine($"{failures.Count} calls failed:");
foreach (var failure in failures.Take(shownFailures))
{
    Console.Error.WriteLine($"- {failure.Request.Name}, {failure.Request.Group}: {failure.Problem}");
}

if (failures.Count > shownFailures)
{
    Console.Error.WriteLine($"- and {failures.Count - shownFailures} more");
}

return 1;

Outcome Measure(Request request)
{
    try
    {
        var (result, bytes, duration) = plugin.Call(request.Operation, InputOf(request), request.Seed, request.Locale);
        var megabytes = bytes / (1024.0 * 1024.0);
        return new Outcome(request, megabytes, duration.TotalMilliseconds, ProblemOf(request, megabytes, result));
    }
    catch (Exception exception)
    {
        return new Outcome(request, 0, 0, $"{exception.GetType().Name}: {exception.Message}");
    }
}

string? ProblemOf(Request request, double megabytes, string result) =>
    megabytes > request.Limit
        ? string.Create(CultureInfo.InvariantCulture, $"{megabytes:F1} MB, the limit is {request.Limit} MB")
        : request.ExpectsNoIssue && result != "[]" ? $"unexpected issues {result}" : null;

string InputOf(Request request) =>
    request.Offered is null
        ? request.Input
        : $"{request.Input[..^1]},\"offered\":{{{string.Join(",", request.Offered.Select(list => $"{JsonSerializer.Serialize(list.Key)}:{offered[list.Value]}"))}}}}}";

Request ReadPlayed(string line)
{
    using var document = JsonDocument.Parse(line);
    var request = document.RootElement;
    var operation = request.GetProperty("operation").GetString()!;
    return new Request(
        request.GetProperty("character").GetString()!,
        request.GetProperty("group").GetString()!,
        operation,
        request.GetProperty("input").GetRawText(),
        Limit: request.TryGetProperty("limit", out var own) ? own.GetDouble() : limitedOperations.Contains(operation) ? limit : null,
        ExpectsNoIssue: request.GetProperty("expectsNoIssue").GetBoolean(),
        Locale: request.TryGetProperty("locale", out var locale) ? locale.GetString()! : "en",
        Offered: request.TryGetProperty("offered", out var lists)
            ? lists.EnumerateObject().ToDictionary(list => list.Name, list => list.Value.GetInt32())
            : null);
}

List<string> ReadSteps(string path)
{
    using var document = JsonDocument.Parse(File.ReadAllText(path));
    return document.RootElement.GetProperty("workflows").EnumerateArray()
        .SelectMany(workflow => workflow.GetProperty("steps").EnumerateArray()
            .Select(step => $"{workflow.GetProperty("id").GetString()} {step.GetProperty("id").GetString()}"))
        .ToList();
}

List<Request> ReadGolden(string path)
{
    using var document = JsonDocument.Parse(File.ReadAllText(path));
    return document.RootElement.EnumerateArray()
        .Where(golden => stepOperations.Contains(golden.GetProperty("operation").GetString()))
        .Select(golden => new Request(
            golden.GetProperty("name").GetString()!,
            $"golden {golden.GetProperty("operation").GetString()}",
            golden.GetProperty("operation").GetString()!,
            golden.GetProperty("input").GetRawText(),
            Limit: limit,
            ExpectsNoIssue: false,
            golden.GetProperty("seed").GetInt32(),
            golden.TryGetProperty("locale", out var locale) ? locale.GetString()! : "en"))
        .ToList();
}

static string SourceDirectory([CallerFilePath] string path = "") => Path.GetDirectoryName(path)!;

internal sealed record Request(
    string Name,
    string Group,
    string Operation,
    string Input,
    double? Limit,
    bool ExpectsNoIssue,
    int Seed = 0,
    string Locale = "en",
    IReadOnlyDictionary<string, int>? Offered = null);

internal sealed record Outcome(Request Request, double Megabytes, double Milliseconds, string? Problem);
