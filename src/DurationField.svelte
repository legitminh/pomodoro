<!--
  A whole-number field for one part of a clock's duration. Entering it selects the whole number so
  typing replaces it; an empty field counts as zero. ArrowUp/ArrowDown nudge by one while editing.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { TextBox } from '@legitminh/keyflow';

  let { value, max, label, onchange }: {
    value: number;
    max: number;
    label: string;
    onchange: (value: number) => void;
  } = $props();

  const pad = (n: number) => String(n).padStart(2, '0');
  const clamp = (n: number) => Math.max(0, Math.min(max, Math.floor(n)));
  let draft = $state('');
  let editing = false;
  let field: HTMLSpanElement;

  $effect(() => { const current = value; if (!editing) draft = pad(current); });

  async function enter() {
    editing = true;
    draft = String(value);
    await tick();
    requestAnimationFrame(() => field.querySelector<HTMLTextAreaElement | HTMLInputElement>('textarea, input')?.select());
  }
  function commit(text: string) {
    editing = false;
    const trimmed = text.trim();
    const parsed = trimmed === '' ? 0 : Number(trimmed);
    const next = Number.isFinite(parsed) ? clamp(parsed) : value;
    draft = pad(next);
    if (next !== value) onchange(next);
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<span class="duration-field" bind:this={field}
  onkeydown={(event) => {
    if (!editing || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    event.preventDefault();
    const base = draft.trim() === '' ? 0 : Number(draft);
    draft = String(clamp((Number.isFinite(base) ? base : value) + (event.key === 'ArrowUp' ? 1 : -1)));
  }}>
  <TextBox bind:value={draft} singleLine {label} inputmode="numeric" spellcheck={false}
    onenter={enter} onexit={commit} />
</span>

<style>
  .duration-field { display: inline-block; vertical-align: middle; --textbox-width: 3ch; }
</style>
