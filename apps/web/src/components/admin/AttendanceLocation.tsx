export function AttendanceLocation({ record }: { record: any }) {
  const lat = Number(record.latitude);
  const lng = Number(record.longitude);

  const available =
    record.latitude != null &&
    record.longitude != null &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180;

  if (!available) {
    return <span className="text-xs text-amber-600">
      Location Not Captured
    </span>;
  }

  const mapsUrl =
    `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

  return (
    <div className="min-w-[150px] space-y-1 text-xs">
      <a
        href={mapsUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="cursor-pointer font-semibold text-blue-600 hover:underline"
      >
        View Location on Map
      </a>
      <p className="font-mono">
        {lat.toFixed(6)}, {lng.toFixed(6)}
      </p>
      <p>
        Accuracy: {record.accuracy_meters != null
          ? `±${Math.round(record.accuracy_meters)} m`
          : "Unknown"}
      </p>
    </div>
  );
}
