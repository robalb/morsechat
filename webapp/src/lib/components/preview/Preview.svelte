<script lang="ts">
  import IconButton from '@smui/icon-button';

  import Icon from '$lib/components/icon/Icon.svelte';
  import { describe, label } from '$lib/morse/abbreviations';
  import { keyer } from '$lib/morse/keyer.svelte';
  import { user } from '$lib/state/session.svelte';

  let { class: className = '' }: { class?: string } = $props();

  let prosigns = $derived(user.settings.transmit_prosigns && user.settings.explain_prosigns);
</script>

<div class="preview {className}">
  <div class="progress" style="width: {keyer.progress}%"></div>
  <div class="text">
    <p data-harness="preview-text">{#each keyer.text as { text, abbreviation }, i (i)}{#if abbreviation && prosigns}<span class="abbr" class:overline={abbreviation.overline} tabindex="0" role="button" data-word={abbreviation.word} data-meaning={describe(abbreviation)}>{label(text, abbreviation)}</span>{:else}{text}{/if}{/each}</p>
    <IconButton
      aria-label="cancel message"
      onclick={() => keyer.clear()}
      disabled={keyer.empty}><Icon name="delete_outline" /></IconButton
    >
  </div>
</div>

<style>
  .preview {
    background-color: var(--gray-80);
  }
  .preview .progress {
    height: 2px;
    width: 100%;
    background-color: var(--gray-95);
    opacity: 0.8;
  }
  .preview .text {
    white-space: pre-wrap;
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-left: 1rem;
    height: 100%;
  }
  .preview .text p {
    flex: 1;
    min-width: 0;
  }
</style>
