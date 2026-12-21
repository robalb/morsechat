<script lang="ts">
  import IconButton from '@smui/icon-button';

  import Icon from '$lib/components/icon/Icon.svelte';
  import { describe, label, shade } from '$lib/morse/abbreviations';
  import { keyer } from '$lib/morse/keyer.svelte';
  import { user } from '$lib/state/session.svelte';

  let { class: className = '' }: { class?: string } = $props();
</script>

<div class="preview {className}">
  <div class="progress" style="width: {keyer.progress}%"></div>
  <div class="text">
    <p data-harness="preview-text" class:explain={user.settings.explain_prosigns} class:upper={user.settings.uppercase}>{#each keyer.text as { text, abbreviation }, i (i)}{#if abbreviation && user.settings.transmit_prosigns}<span class="abbr" class:overline={abbreviation.overline} style:--tone={shade(abbreviation)} tabindex="0" role="button" data-word={abbreviation.word} data-meaning={describe(abbreviation)}>{label(text, abbreviation)}</span>{:else}{text}{/if}{/each}</p>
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
    text-transform: lowercase;
  }
  .preview .text p.upper {
    text-transform: uppercase;
  }
</style>
