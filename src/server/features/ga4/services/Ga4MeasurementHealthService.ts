import { Ga4ConnectionRepository } from "@/server/features/ga4/repositories/Ga4ConnectionRepository";
import { createGa4AdminClient } from "@/server/lib/ga4Client";
import { Ga4ReportError } from "@/server/lib/ga4Errors";
import { mapGa4ReportError } from "@/server/features/ga4/services/Ga4ReportingService";

async function getMeasurementHealth(
  projectId: string,
  options?: { includeCustomDefinitions?: boolean }, // playbook-seam
) {
  const connection = await Ga4ConnectionRepository.getByProjectId(projectId);
  if (!connection) {
    throw new Ga4ReportError(
      "ga4_not_connected",
      "Google Analytics is not connected for this project.",
    );
  }
  const client = createGa4AdminClient({
    userId: connection.connectedByUserId,
    ga4AccountId: connection.ga4AccountId,
  });
  const includeCustom = options?.includeCustomDefinitions ?? true;
  try {
    // playbook-seam: fetch property metadata in parallel and fan out web-stream
    // enhanced-measurement lookups concurrently instead of serially.
    const [streams, keyEvents, customDimensions, customMetrics] =
      await Promise.all([
        client.listDataStreams(connection.propertyId),
        client.listKeyEvents(connection.propertyId),
        includeCustom
          ? client.listCustomDimensions(connection.propertyId)
          : Promise.resolve([]),
        includeCustom
          ? client.listCustomMetrics(connection.propertyId)
          : Promise.resolve([]),
      ]);
    const webStreamList = streams.filter(
      (stream) => stream.type === "WEB_DATA_STREAM",
    );
    const webStreams = await Promise.all(
      webStreamList.map(async (stream) => {
        const enhancedMeasurement = await client.getEnhancedMeasurementSettings(
          stream.name,
        );
        return {
          streamId: stream.name.split("/").at(-1) ?? stream.name,
          displayName: stream.displayName,
          measurementId: stream.webStreamData?.measurementId ?? null,
          defaultUri: stream.webStreamData?.defaultUri ?? null,
          createTime: stream.createTime ?? null,
          updateTime: stream.updateTime ?? null,
          enhancedMeasurement,
        };
      }),
    );
    const issues: string[] = [];
    if (webStreams.length === 0) issues.push("no_web_stream");
    if (
      webStreams.length > 0 &&
      webStreams.every((stream) => !stream.enhancedMeasurement.streamEnabled)
    ) {
      issues.push("enhanced_measurement_disabled");
    }
    if (
      webStreams.length > 0 &&
      webStreams.every(
        (stream) =>
          !stream.enhancedMeasurement.streamEnabled ||
          !stream.enhancedMeasurement.siteSearchEnabled,
      )
    ) {
      issues.push("site_search_measurement_disabled");
    }
    if (keyEvents.length === 0) issues.push("no_key_events_configured");

    return {
      status: "ok" as const,
      source: {
        provider: "google_analytics_admin" as const,
        propertyId: connection.propertyId,
        propertyDisplayName: connection.propertyDisplayName,
      },
      summary: {
        dataStreamCount: streams.length,
        webStreamCount: webStreams.length,
        keyEventCount: keyEvents.length,
        customDimensionCount: customDimensions.length,
        customMetricCount: customMetrics.length,
        issueCount: issues.length,
      },
      issues,
      webStreams,
      otherStreams: streams
        .filter((stream) => stream.type !== "WEB_DATA_STREAM")
        .map((stream) => ({
          streamId: stream.name.split("/").at(-1) ?? stream.name,
          type: stream.type,
          displayName: stream.displayName,
        })),
      keyEvents,
      customDefinitions: {
        dimensions: customDimensions,
        metrics: customMetrics,
      },
    };
  } catch (error) {
    mapGa4ReportError(error);
  }
}

export const Ga4MeasurementHealthService = { getMeasurementHealth };
