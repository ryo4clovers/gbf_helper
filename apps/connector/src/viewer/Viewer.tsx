import type { Payload } from "@gbf/ui/payload";
import { useSyncExternalStore } from "react";
import { getAllApiCalls, getApiCallById } from "../storage/db.js";
import { mount } from "../shared/ui";
import { RecordList } from "./RecordList";
import {
  createRecorderState,
  findRecordedWeaponSkills,
  registerRecorderWebMcpTools,
  searchRecordedApiCalls,
  serializeRecordedApiCall,
} from "./webmcp.js";

let currentFilters: string[] = [];
registerRecorderWebMcpTools({
  modelContext: (document as Document & {modelContext?: unknown}).modelContext,
  getRecorderState: async () => {
    return createRecorderState({
      apiCalls: await getAllApiCalls(),
      assets: [],
      filters: currentFilters,
    });
  },
  searchApiCalls: async (input: Payload) => searchRecordedApiCalls(await getAllApiCalls(), input),
  getApiCall: async ({ recordId }: {recordId: number}) => serializeRecordedApiCall(await getApiCallById(recordId)),
  findWeaponSkills: async (input: Payload) => findRecordedWeaponSkills(await getAllApiCalls(), input),
  onRegistrationError: (error: unknown) => console.warn("WebMCP tool registration failed", error),
});

const narrow = window.matchMedia?.("(max-width: 959px)");
function subscribe(onChange: () => void) {
  narrow?.addEventListener("change", onChange);
  return () => narrow?.removeEventListener("change", onChange);
}

function Viewer() {
  const compact = useSyncExternalStore(subscribe, () => narrow?.matches ?? false);
  return (
    <main>
      <RecordList panel={compact} onFiltersChange={(filters) => { currentFilters = filters; }} />
    </main>
  );
}

mount(<Viewer />);
