<script lang="ts">
  import FormField from '@smui/form-field';
  import Radio from '@smui/radio';
  import Slider from '@smui/slider';
  import Switch from '@smui/switch';

  import type { KeyMode } from '$lib/api/types';
  import { user } from '$lib/state/session.svelte';
  import './controls.css';

  let { class: className = '' }: { class?: string } = $props();

  const modeDescriptions: Record<KeyMode, string> = {
    straight:
	  'Straight mode is the simplest form of Morse code keying, where each press and release of the key directly controls the transmission of a tone.',
    yambic:
	  'Iambic A mode uses two keys (called paddles), one for dots and one for dashes. Holding both paddles automatically alternates between dots and dashes. '+
      'The speed at which the paddles repeat can be set with the iambic keyer WPM (words per minute) slider.',
    yambic_b:
	  'Iambic B mode is similar to Iambic A. It also uses two paddles and automatically alternates between dots and dashes when both are held. '+
	  'However, releasing both paddles after a squeeze automatically sends an additional opposite element.',
  };

  let modeDescription = $derived(modeDescriptions[user.settings.key_mode]);
</script>

<div class="controls {className}">
  <h2>Advanced settings</h2>

  <p>submit delay</p>
  <Slider bind:value={user.settings.submit_delay} min={5} max={50} discrete />

  <p>key frequency</p>
  <Slider bind:value={user.settings.key_frequency} min={200} max={1000} discrete />

  <p>key mode</p>
  <div class="radio-row">
    <FormField>
      <Radio bind:group={user.settings.key_mode} value="straight" />
      {#snippet label()}straight{/snippet}
    </FormField>
    <FormField>
      <Radio bind:group={user.settings.key_mode} value="yambic" />
      {#snippet label()}iambic A{/snippet}
    </FormField>
    <FormField>
      <Radio bind:group={user.settings.key_mode} value="yambic_b" />
      {#snippet label()}iambic B{/snippet}
    </FormField>
  </div>

  <p class="mode-description">{modeDescription}</p>

  <p style="margin-top: 1rem">iambic paddle order</p>
  <div class="radio-row">
    <FormField>
      <Radio bind:group={user.settings.left_is_dot} value={true} />
      {#snippet label()}left is dit{/snippet}
    </FormField>
    <FormField>
      <Radio bind:group={user.settings.left_is_dot} value={false} />
      {#snippet label()}right is dit{/snippet}
    </FormField>
  </div>

  <div class="control-row" style="margin-top: 1rem">
    <p>uppercase letters</p>
    <Switch bind:checked={user.settings.uppercase} color="secondary" icons={false} />
  </div>
</div>

<style>
  .radio-row {
    flex-direction: row;
    align-items: center;
  }

  .mode-description {
    padding: 0.6rem 0.75rem;
    border-radius: 4px;
    color: rgba(255, 255, 255, 0.7);
    font-size: 0.8rem;
    line-height: 1.5;
    background-color: rgba(255, 255, 255, 0.04);
  }
</style>
