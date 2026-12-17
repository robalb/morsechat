<script module lang="ts">
  export const glossary = $state({ open: false, word: '' });
</script>

<script lang="ts">
  import { tick } from 'svelte';

  import Dialog, { Content, Title } from '@smui/dialog';
  import IconButton from '@smui/icon-button';

  import Icon from '$lib/components/icon/Icon.svelte';
  import { abbreviations, annotate, describe, examples, label, prosigns, qcodes, shade } from '$lib/morse/abbreviations';
  import '../dialog/dialog.css';

  const sections = [
    ['Prosigns', prosigns],
    ['Abbreviations', abbreviations],
    ['Q codes', qcodes],
  ] as const;

  let tip = $state<{ text: string; x: number; y: number } | null>(null);
  let width = $state(0);
  let innerWidth = $state(0);
  let left = $derived(tip ? Math.max(8, Math.min(tip.x - width / 2, innerWidth - width - 8)) : 0);

  function target(e: Event) {
    return e.target instanceof Element ? e.target.closest<HTMLElement>('.explain .abbr') : null;
  }

  function show(e: Event) {
    const abbr = target(e);
    if (!abbr) return;
    const { left, right, top } = abbr.getBoundingClientRect();
    tip = { text: abbr.dataset.meaning ?? '', x: (left + right) / 2, y: top };
  }

  function select(e: MouseEvent | KeyboardEvent) {
    const abbr = target(e);
    if (!abbr || (e instanceof KeyboardEvent && e.key !== 'Enter')) return;
    glossary.word = abbr.dataset.word ?? '';
    tip = null;
    if (glossary.open) void tick().then(reveal);
    glossary.open = true;
  }

  function escape(e: KeyboardEvent) {
    if (!glossary.open || e.key !== 'Escape') return;
    e.stopPropagation();
    glossary.open = false;
  }

  function reveal() {
    document.querySelector('.glossary-dialog .selected')?.scrollIntoView({ block: 'center' });
  }
</script>

<svelte:window bind:innerWidth onkeydowncapture={escape} />
<svelte:document
  onmouseover={show}
  onfocusin={show}
  onmouseout={() => (tip = null)}
  onfocusout={() => (tip = null)}
  onscrollcapture={() => (tip = null)}
  onclick={select}
  onkeydown={select}
/>

{#if tip}
  <div class="tip" role="tooltip" bind:offsetWidth={width} style:left="{left}px" style:top="{tip.y}px">
    {tip.text}
  </div>
{/if}

<Dialog
  bind:open={glossary.open}
  class="mui-dialog glossary-dialog"
  aria-labelledby="glossary-title"
  onSMUIDialogOpened={reveal}
>
  <Title>
    <IconButton aria-label="close" onclick={() => (glossary.open = false)}><Icon name="close" /></IconButton>
  </Title>
  <Content>
    <section>
      <h2 id="glossary-title">Prosigns and abbreviations</h2>
      <p class="">
		Some characters and abbreviations carry a special meaning in morse code.
		Activate "transmit prosigns and abbreviations" in your settings to have
		them highlighted in your messages.
      </p>
    </section>
    <section class="explain">
      <h2>Examples</h2>
      {#each examples as example (example.text)}
        <p class="example">{#each annotate(example.text, true) as { text, abbreviation }, i (i)}{#if abbreviation}<span class="abbr" class:overline={abbreviation.overline} style:--tone={shade(abbreviation)} tabindex="0" role="button" data-word={abbreviation.word} data-meaning={describe(abbreviation)}>{label(text, abbreviation)}</span>{:else}{text}{/if}{/each}</p>
        <p class="caption">{example.meaning}</p>
      {/each}
    </section>
    {#each sections as [title, entries] (title)}
      <section>
        <h2>{title}</h2>
        <dl>
          {#each entries as entry (entry.word)}
            <div class:selected={entry.word === glossary.word}>
              <dt><span class:overline={entry.overline}>{label(entry.word, entry)}</span></dt>
              <dd>{entry.meaning}{#if entry.prosign}<span class="same">(also written as: <span class:overline={!entry.overline}>{entry.overline ? entry.word : entry.prosign}</span>)</span>{/if}</dd>
            </div>
          {/each}
        </dl>
      </section>
    {/each}
  </Content>
</Dialog>

<style>
  :global(.explain .abbr) {
    color: var(--abbr-text);
    background-color: var(--tone);
    border: 1px solid oklch(from var(--tone) 72% c h / 0.4);
    padding: 0 2px;
    border-radius: 2px;
    cursor: pointer;
  }
  :global(.overline) {
    text-decoration: overline;
  }
  :global(.explain .abbr:focus-visible) {
    outline: 1px solid currentColor;
    outline-offset: 2px;
  }

  .tip {
    position: fixed;
    z-index: 1000;
    width: max-content;
    max-width: calc(100vw - 16px);
    transform: translateY(calc(-100% - 6px));
    padding: 6px 10px;
    border-radius: 4px;
    background-color: #616161;
    color: #fff;
    font-size: 1rem;
    pointer-events: none;
  }

  :global(.mdc-dialog.mui-dialog.glossary-dialog .mdc-dialog__surface) {
    width: 560px;
  }
  :global(.mdc-dialog.mui-dialog.glossary-dialog .mdc-dialog__content) {
    padding: 16px 24px;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
    border-bottom: 1px solid rgba(255, 255, 255, 0.12);
  }

  section {
    padding: 1rem;
  }
  h2 {
    margin-top: 0;
  }
  .hint {
    margin: 0;
    padding: 0.6rem 0.75rem;
    border-radius: 4px;
    color: rgba(255, 255, 255, 0.7);
    font-size: 0.8rem;
    line-height: 1.5;
    background-color: rgba(255, 255, 255, 0.04);
  }
  p{
    line-height: 1.6;
  }
  .example {
    margin: 1.6rem 0 0;
    line-height: 1.6;
    white-space: pre-wrap;
  }
  .caption {
    margin: 0;
    color: rgba(255, 255, 255, 0.7);
    font-size: 0.8rem;
	line-height: 1.6rem;
  }
  dl {
    margin: 0;
  }
  dl div {
    display: grid;
    grid-template-columns: 7rem 1fr;
    align-items: center;
    min-height: 2.25rem;
    margin: 0 -0.5rem;
    padding: 0 0.5rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.12);
  }
  dl div:first-child {
    border-top: 1px solid rgba(255, 255, 255, 0.12);
  }
  dl div.selected {
	background-color: #fff669;
    color: #1e1e1e;
  }
  dt {
    font-weight: 500;
  }
  dd {
    margin: 0;
  }
  .same {
    margin-left: 0.3em;
    opacity: 0.6;
  }</style>
