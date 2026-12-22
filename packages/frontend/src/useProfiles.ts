/**
 * The profile list management shared by the request/response display settings
 * and the Automate table: the selection, New/Update/Rename/Delete, and
 * Import/Export with the trust-boundary caps. Parameterised by a settings kind
 * (its coercer, file parser/serialiser and `capture`/`apply`), so each kind
 * keeps its own store and file format. The refs it returns are driven by the
 * template; the caller persists `profiles`/`activeProfileId` in `sdk.storage`.
 */
import { computed, type Ref, ref } from "vue";

import { type NamedProfile, newId, uniqueName } from "./profiles";
import type { FrontendSDK } from "./types";

// Caps at the import trust boundary: a profiles file holds only display
// settings, so a large one is either a mistake or hostile. Without them a
// crafted file would bloat sdk.storage and reload on every open.
const MAX_IMPORT_BYTES = 1_000_000;
const MAX_PROFILES = 200;

export function useProfiles<S>(opts: {
  sdk: FrontendSDK;
  storedProfiles: unknown;
  storedActiveId: string | undefined;
  coerceList: (v: unknown) => NamedProfile<S>[];
  parseFile: (text: string) => NamedProfile<S>[];
  serialize: (profiles: NamedProfile<S>[]) => string;
  fileName: string;
  // Opens the hidden file input. The component owns the one `useTemplateRef`
  // (calling it twice with the same name throws "Cannot redefine property").
  pickFile: () => void;
  capture: () => S;
  apply: (s: S) => void;
}) {
  const { sdk } = opts;
  const profiles = ref(opts.coerceList(opts.storedProfiles)) as Ref<
    NamedProfile<S>[]
  >;
  // Reuse the last selection only if it still exists; otherwise start with none
  // selected so the dropdown shows the placeholder and the first profile stays
  // pickable (a native select can't re-fire change on the option it shows).
  const activeProfileId = ref(
    profiles.value.some((p) => p.id === opts.storedActiveId)
      ? (opts.storedActiveId ?? "")
      : "",
  );

  const applyProfile = (id: string) => {
    const profile = profiles.value.find((p) => p.id === id);
    if (!profile) {
      activeProfileId.value = "";
      return;
    }
    opts.apply(profile.settings);
    activeProfileId.value = id;
  };
  const onSelect = (event: Event) => {
    applyProfile((event.target as HTMLSelectElement).value);
  };
  const activeProfile = computed(() =>
    profiles.value.find((p) => p.id === activeProfileId.value),
  );
  // The selected profile stays selected while the user tweaks; `modified`
  // reports when the shown settings have diverged from it, so the dropdown
  // never lies and Update can save them back. Compared as JSON: both sides are
  // produced in the same key order (capture and the coercer agree), so a value
  // difference is the only thing that shows up.
  const modified = computed(() => {
    const saved = activeProfile.value?.settings;
    if (saved === undefined) return false;
    return JSON.stringify(opts.capture()) !== JSON.stringify(saved);
  });
  const updateProfile = () => {
    const id = activeProfileId.value;
    profiles.value = profiles.value.map((p) =>
      p.id === id ? { ...p, settings: opts.capture() } : p,
    );
  };

  const naming = ref<"new" | "rename">();
  const draftName = ref("");
  const startNew = () => {
    draftName.value = "";
    naming.value = "new";
  };
  const startRename = () => {
    draftName.value =
      profiles.value.find((p) => p.id === activeProfileId.value)?.name ?? "";
    naming.value = "rename";
  };
  const saveName = () => {
    const typed = draftName.value;
    if (naming.value === "new") {
      const id = newId();
      profiles.value = [
        ...profiles.value,
        {
          id,
          name: uniqueName(typed, profiles.value),
          settings: opts.capture(),
        },
      ];
      activeProfileId.value = id;
    } else if (naming.value === "rename") {
      const id = activeProfileId.value;
      profiles.value = profiles.value.map((p) =>
        p.id === id
          ? {
              ...p,
              name: uniqueName(
                typed,
                profiles.value.filter((o) => o.id !== id),
              ),
            }
          : p,
      );
    }
    naming.value = undefined;
  };
  const removeProfile = () => {
    profiles.value = profiles.value.filter(
      (p) => p.id !== activeProfileId.value,
    );
    activeProfileId.value = "";
  };

  const exportProfiles = () => {
    if (profiles.value.length === 0) return;
    const link = document.createElement("a");
    link.href = `data:application/json;charset=utf-8,${encodeURIComponent(
      opts.serialize(profiles.value),
    )}`;
    link.download = opts.fileName;
    document.body.append(link);
    link.click();
    link.remove();
  };
  const importProfiles = () => {
    opts.pickFile();
  };
  const onImport = async (event: Event) => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      sdk.window.showToast("That file is too large to be a profiles file.", {
        variant: "error",
      });
      return;
    }
    try {
      const incoming = opts.parseFile(await file.text());
      if (profiles.value.length + incoming.length > MAX_PROFILES) {
        sdk.window.showToast(`Too many profiles (${MAX_PROFILES} at most).`, {
          variant: "error",
        });
        return;
      }
      let merged = profiles.value;
      for (const p of incoming)
        merged = [
          ...merged,
          {
            id: newId(),
            name: uniqueName(p.name, merged),
            settings: p.settings,
          },
        ];
      profiles.value = merged;
      sdk.window.showToast(
        `Imported ${incoming.length} profile${incoming.length === 1 ? "" : "s"}`,
        { variant: "success", duration: 1500 },
      );
    } catch {
      sdk.window.showToast(
        "Could not import the file. Is it a BetterScreenshot profiles file?",
        { variant: "error" },
      );
    }
  };

  return {
    profiles,
    activeProfileId,
    naming,
    draftName,
    modified,
    onSelect,
    startNew,
    startRename,
    saveName,
    updateProfile,
    removeProfile,
    exportProfiles,
    importProfiles,
    onImport,
  };
}
