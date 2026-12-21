<!-- SPDX-License-Identifier: Apache-2.0 -->
<!--
  editor/src/app/AddOnsWindow.vue

  Tools → Add-ons… in ThingStudio App: lists each index's add-ons and installs, updates and removes them
  (interfaces/package-index/SPEC.md §1). What to show and offer is decided in add-ons.ts; this draws it and makes the
  calls. main.ts passes in what only it can do: reading everything again, and what the open flow uses.

  One change at a time: the other buttons wait. The window can be closed meanwhile; the change goes on, and its
  result is a console line as well as a line here.
-->
<template>
  <dialog ref="dialog" class="add-ons" aria-labelledby="addOnsTitle">
    <form method="dialog" @submit="onSubmit">
      <h2 id="addOnsTitle">Add-ons</h2>
      <p>Extra nodes, boards and example flows to install.</p>
      <p v-if="loading" role="status">Getting the list…</p>
      <p v-if="failure" class="dialog-error" role="alert">{{ failure }}</p>

      <section v-for="index in indexes" :key="index.id" class="add-on-index">
        <h3>{{ index.name }}</h3>
        <p :class="{ 'dialog-error': indexLine(index).bad }">{{ indexLine(index).text }}</p>
        <p v-for="line in refusedLines(index)" :key="line" class="dialog-error">{{ line }}</p>
        <p v-if="index.source !== null && index.packages.length === 0">The list is empty.</p>

        <article v-for="pkg in index.packages" :key="pkg.id" class="add-on" :class="{ unusable: !pkg.installed && pkg.offered === null }" :data-add-on="pkg.id">
          <div class="add-on-head">
            <strong class="add-on-name">{{ pkg.name }}</strong>
            <span v-if="pkg.installed" class="add-on-version">Installed{{ pkg.installed.version ? ` ${pkg.installed.version}` : "" }}</span>
          </div>
          <p v-if="pkg.summary">{{ pkg.summary }}</p>
          <p v-for="line in linesOf(index, pkg)" :key="line.text" :class="{ 'dialog-error': line.bad }">{{ line.text }}</p>

          <div v-if="asking?.key === keyOf(index, pkg)" class="add-on-ask" role="alertdialog" :aria-label="pkg.name">
            <p>{{ asking.text }}</p>
            <div class="dialog-buttons">
              <button type="button" @click="asking = null">Cancel</button>
              <button type="button" class="primary add-on-confirm" @click="asking.go()">{{ asking.label }}</button>
            </div>
          </div>
          <div v-else class="add-on-actions">
            <a v-if="pkg.docs.startsWith('https://')" :href="pkg.docs" target="_blank" rel="noopener">Read more</a>
            <span class="spacer"></span>
            <span v-if="busy?.key === keyOf(index, pkg)" role="status">{{ busy.text }}</span>
            <template v-else>
              <select v-if="usableVersions(pkg).length > 1" :value="versionOf(index, pkg)" :disabled="busy !== null" :aria-label="`Version of ${pkg.name}`" @change="chosen[keyOf(index, pkg)] = ($event.target as HTMLSelectElement).value">
                <option v-for="v in usableVersions(pkg)" :key="v" :value="v">{{ v }}</option>
              </select>
              <button v-if="actionOf(index, pkg)" type="button" class="primary" :disabled="busy !== null" @click="onInstall(index, pkg)">{{ actionOf(index, pkg)!.label }}</button>
              <button v-if="pkg.installed" type="button" :disabled="busy !== null" @click="onRemove(index, pkg)">Remove</button>
            </template>
          </div>
          <p v-if="result?.key === keyOf(index, pkg)" :class="result.bad ? 'dialog-error' : 'dialog-ok'" :role="result.bad ? 'alert' : 'status'">{{ result.text }}</p>
        </article>
        <!-- An add-on no longer listed goes from the window once removed, and its row with it. -->
        <p v-if="result && result.index === index.id && !index.packages.some((p) => keyOf(index, p) === result!.key)" class="dialog-ok" role="status">{{ result.text }}</p>
      </section>

      <div class="dialog-buttons">
        <button v-if="retry" type="button" :disabled="loading || busy !== null" @click="load">Try again</button>
        <button value="close">Close</button>
      </div>
    </form>
  </dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, shallowRef } from "vue";
import type { AddOnIndex, AddOnPackage, InstalledAddOn } from "../flow-file/admin-api-client.js";
import {
  actionFor, addOnLabel, addOnLines, canRetry, defaultVersion, indexLine, installedLine, loadedAddOns, refusedLines,
  removalWarning, usableVersions, withInstalled, type AddOnAction, type AddOnLine, type AddOnUse,
} from "./add-ons.js";
import { addOnProblems } from "./rete/custom-nodes-store.js";

const props = defineProps<{
  list: () => Promise<AddOnIndex[]>;
  install: (index: string, id: string, version: string) => Promise<InstalledAddOn>;
  remove: (index: string, id: string) => Promise<void>;
  /** Reads boards, nodes and examples again (main.ts's reloadInstalled). */
  reload: () => Promise<void>;
  /** What the open flow uses from the add-on with this label. */
  usedBy: (label: string) => AddOnUse;
  log: (text: string, bad: boolean) => void;
}>();

const dialog = ref<HTMLDialogElement>();
const indexes = shallowRef<AddOnIndex[]>([]);
const loading = ref(false);
/** The whole request failed: the backend isn't answering, or its own files are damaged. */
const failure = ref("");
const busy = ref<{ key: string; text: string } | null>(null);
const asking = ref<{ key: string; text: string; label: string; go: () => void } | null>(null);
const result = ref<{ key: string; index: string; text: string; bad: boolean } | null>(null);
const chosen = reactive<Record<string, string>>({});

const retry = computed(() => failure.value !== "" || indexes.value.some(canRetry));

const keyOf = (index: AddOnIndex, pkg: AddOnPackage): string => `${index.id}/${pkg.id}`;
const problemsOf = (index: AddOnIndex, pkg: AddOnPackage): readonly string[] => addOnProblems(addOnLabel(loadedAddOns.value, index.id, pkg.id));
const linesOf = (index: AddOnIndex, pkg: AddOnPackage): AddOnLine[] => addOnLines(pkg, pkg.installed ? problemsOf(index, pkg) : []);
const versionOf = (index: AddOnIndex, pkg: AddOnPackage): string | null => chosen[keyOf(index, pkg)] ?? defaultVersion(pkg);
const actionOf = (index: AddOnIndex, pkg: AddOnPackage): AddOnAction | null => actionFor(pkg, versionOf(index, pkg));

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

async function load(): Promise<void> {
  if (loading.value) return;
  loading.value = true;
  failure.value = "";
  asking.value = null;
  try {
    indexes.value = await props.list();
    for (const index of indexes.value) {
      if (index.refusal) props.log(index.refusal.message, true);
      for (const line of refusedLines(index)) props.log(line, true);
    }
  } catch (err) {
    failure.value = errorText(err);
    props.log(failure.value, true);
  } finally {
    loading.value = false;
  }
}

async function ask(key: string, text: string, label: string, go: () => void): Promise<void> {
  asking.value = { key, text, label, go };
  await nextTick();
  dialog.value?.querySelector<HTMLElement>(".add-on-ask button")?.focus();
}

function onInstall(index: AddOnIndex, pkg: AddOnPackage): void {
  const action = actionOf(index, pkg);
  if (!action) return;
  const go = (): void => void change(index, pkg, action.version);
  if (action.warnCode) {
    void ask(keyOf(index, pkg), `${pkg.name} ${action.version} runs Python on your board, and in the editor's sandbox when you compile.`, action.label, go);
  } else go();
}

function onRemove(index: AddOnIndex, pkg: AddOnPackage): void {
  const label = addOnLabel(loadedAddOns.value, index.id, pkg.id);
  const warning = removalWarning(index, pkg, label === null ? { nodes: [], board: null } : props.usedBy(label));
  const go = (): void => void change(index, pkg, null);
  if (warning !== null) void ask(keyOf(index, pkg), warning, "Remove", go);
  else go();
}

/** Installs `version`, or removes when it is null. A refusal changes nothing (SPEC §7), so its line is the result. */
async function change(index: AddOnIndex, pkg: AddOnPackage, version: string | null): Promise<void> {
  const key = keyOf(index, pkg);
  if (busy.value) return;
  asking.value = null;
  result.value = null;
  busy.value = { key, text: version === null ? "Removing…" : "Installing…" };
  try {
    const installed = version === null ? null : await props.install(index.id, pkg.id, version);
    if (version === null) await props.remove(index.id, pkg.id);
    delete chosen[key];
    indexes.value = withInstalled(indexes.value, index.id, pkg.id, installed);
    await props.reload();
    const now = { ...pkg, installed };
    const text = installed ? installedLine(now, problemsOf(index, now)) : `Removed ${pkg.name}.`;
    result.value = { key, index: index.id, text, bad: false };
    props.log(text, false);
  } catch (err) {
    result.value = { key, index: index.id, text: errorText(err), bad: true };
    props.log(errorText(err), true);
  } finally {
    busy.value = null;
  }
}

/** Return in a field must not close the window: only its Close button submits. */
function onSubmit(event: Event): void {
  if ((event as SubmitEvent).submitter?.getAttribute("value") !== "close") event.preventDefault();
}

defineExpose({
  open(): void {
    if (!busy.value) result.value = null;
    for (const key of Object.keys(chosen)) delete chosen[key];
    dialog.value?.showModal();
    if (!busy.value) void load();
  },
});
</script>

<style scoped>
.add-ons { max-width: 560px; }
h3 { font-size: 13px; margin: 14px 0 4px; }
.add-on { border-top: 1px solid var(--border); padding: 10px 0; }
.add-on p { margin: 4px 0; }
.add-on.unusable .add-on-name, .add-on.unusable > p:not(.dialog-error) { opacity: 0.6; }
.add-on-head { display: flex; justify-content: space-between; gap: 8px; font-size: 13px; }
.add-on-version { color: var(--good); font-size: 12px; white-space: nowrap; }
.add-on-actions { display: flex; align-items: center; gap: 8px; margin-top: 6px; font-size: 12px; min-height: 28px; }
.add-on-actions select { width: auto; margin: 0; }
.spacer { flex: 1 1 auto; }
.add-on-ask { border: 1px solid var(--accent); border-radius: 6px; padding: 8px; margin-top: 6px; }
</style>
