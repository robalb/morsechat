<script lang="ts">
  import Switch from '@smui/switch';

  import { glossary } from '$lib/components/glossary/Glossary.svelte';
  import { user } from '$lib/state/session.svelte';
  import './controls.css';

  function list() {
    glossary.word = '';
    glossary.open = true;
  }
</script>

<div class="controls">
  <h2>Prosigns and abbreviations</h2>
  <div class="switches">
    <p>highlight prosigns</p>
    <Switch bind:checked={user.settings.explain_prosigns} color="secondary" icons={false} />
    <p>transmit prosigns</p>
    <Switch bind:checked={user.settings.transmit_prosigns} color="secondary" icons={false} />
  </div>
  <p><button class="link" type="button" onclick={list}>learn more</button></p>
</div>

<style>
  .switches {
    display: grid;
    grid-template-columns: max-content max-content;
    align-items: center;
    gap: 1rem 1.5rem;
    margin: 1.5rem 0;
  }
  .switches p {
    margin: 0;
  }
  .link {
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: var(--gray-105);
    text-decoration: underline;
    cursor: pointer;
  }
  .link:hover {
    text-decoration: none;
  }
</style>
