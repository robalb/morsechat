<script lang="ts">
  import { tick } from 'svelte';

  import Dialog, { Content, Title } from '@smui/dialog';
  import IconButton from '@smui/icon-button';

  import Icon from '$lib/components/icon/Icon.svelte';
  import { abbreviations, annotate, describe, examples, label, prosigns, qcodes } from '$lib/morse/abbreviations';
  import '../dialog/dialog.css';

  const sections = [
    ['Prosigns', prosigns],
    ['Abbreviations', abbreviations],
    ['Q codes', qcodes],
  ] as const;

  let open = $state(false);
  let word = $state('');
  let tip = $state<{ text: string; x: number; y: number } | null>(null);
  let width = $state(0);
  let innerWidth = $state(0);
  let left = $derived(tip ? Math.max(8, Math.min(tip.x - width / 2, innerWidth - width - 8)) : 0);

  function target(e: Event) {
    return e.target instanceof Element ? e.target.closest<HTMLElement>('.abbr') : null;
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
    word = abbr.dataset.word ?? '';
    tip = null;
    if (open) void tick().then(reveal);
    open = true;
  }

  function reveal() {
    document.querySelector('.glossary-dialog .selected')?.scrollIntoView({ block: 'center' });
  }
</script>

<svelte:window bind:innerWidth />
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
  bind:open
  class="mui-dialog glossary-dialog"
  aria-labelledby="glossary-title"
  onSMUIDialogOpened={reveal}
>
  <Title id="glossary-title">
    <IconButton aria-label="close" onclick={() => (open = false)}><Icon name="close" /></IconButton>
    Prosigns and abbreviations
  </Title>
  <Content>
    <p class="hint">
      Highlighted words carry a special meaning in morse code. Turn on "transmit prosigns and
      abbreviations" in the settings to have them highlighted in your own messages.
    </p>
    <h3>Examples</h3>
    {#each examples as example (example.text)}
      <p class="example">{#each annotate(example.text, true) as { text, abbreviation }, i (i)}{#if abbreviation}<span class="abbr" class:overline={abbreviation.overline} tabindex="0" role="button" data-word={abbreviation.word} data-meaning={describe(abbreviation)}>{label(text, abbreviation)}</span>{:else}{text}{/if}{/each}</p>
      <p class="caption">{example.meaning}</p>
    {/each}
    {#each sections as [title, entries] (title)}
      <h3>{title}</h3>
      <dl>
        {#each entries as entry (entry.word)}
          <div class:selected={entry.word === word}>
            <dt><span class:overline={entry.overline}>{label(entry.word, entry)}</span>{entry.prosign ? ` (${entry.overline ? entry.word : entry.prosign})` : ''}</dt>
            <dd>{entry.meaning}</dd>
          </div>
        {/each}
      </dl>
    {/each}
  </Content>
</Dialog>

<style>
  :global(.abbr) {
    color: var(--pastel-yellow);
    background-color: rgba(255, 213, 122, 0.16);
    box-shadow: 0 0 0 2px rgba(255, 213, 122, 0.16);
    border-radius: 2px;
    cursor: pointer;
  }
  :global(.overline) {
    text-decoration: overline;
  }
  :global(.abbr:focus-visible) {
    outline: 1px solid var(--pastel-yellow);
    outline-offset: 2px;
  }

  .tip {
    position: fixed;
    z-index: 1000;
    width: max-content;
    max-width: calc(100vw - 16px);
    transform: translateY(calc(-100% - 6px));
    padding: 4px 8px;
    border-radius: 4px;
    background-color: #616161;
    color: #fff;
    font-size: 0.8rem;
    pointer-events: none;
  }

  :global(.mdc-dialog.mui-dialog.glossary-dialog .mdc-dialog__surface) {
    width: 600px;
  }
  :global(.mdc-dialog.mui-dialog.glossary-dialog .mdc-dialog__content) {
    padding-top: 0.5rem;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
  }

  h3 {
    margin: 1.2rem 0 0.4rem;
    font-size: 1rem;
    font-weight: 500;
  }
  .hint,
  .caption {
    color: rgba(255, 255, 255, 0.7);
    font-size: 0.85rem;
  }
  .example {
    margin: 0.8rem 0 0;
    white-space: pre-wrap;
  }
  .caption {
    margin: 0.2rem 0 0;
  }
  dl {
    margin: 0;
  }
  dl div {
    display: grid;
    grid-template-columns: 7rem 1fr;
    padding: 0.2rem 0.5rem;
    border-radius: 4px;
  }
  dl div.selected {
    background-color: rgba(255, 213, 122, 0.16);
  }
  dt {
    font-weight: 500;
  }
  dd {
    margin: 0;
  }
</style>
