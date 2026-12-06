<script lang="ts">
  import Button, { Label } from '@smui/button';
  import IconButton from '@smui/icon-button';

  import Icon from '$lib/components/icon/Icon.svelte';
  import { user } from '$lib/state/session.svelte';
  import getDialect, { dialects } from '$lib/utils/dialects';

  let {
    class: className = '',
    closeBtHandler,
  }: { class?: string; closeBtHandler?: () => void } = $props();

  let dialect = $derived(getDialect(user.settings.dialect));

  /** change the current dialect to the next one in the dialects array */
  function rotateDialect() {
    const names = Object.keys(dialects);
    const next = names[(names.indexOf(user.settings.dialect) + 1) % names.length];
    user.settings.dialect = next;
  }
</script>

<div class="sheet {className}">
  <div class="bar">
    <IconButton
      aria-label="close morse view"
      onclick={closeBtHandler}><Icon name="close" /></IconButton
    >
    <Button onclick={rotateDialect}>
      <Label>{dialect.name}</Label>
    </Button>
  </div>
  <div class="list">
    {#each Object.entries(dialect.table) as [code, symbol] (code)}
      <p>{symbol} {code}</p>
    {/each}
  </div>
</div>

<style>
  .sheet {
    background-color: var(--gray-60);
    color: var(--gray-100);
    box-shadow: var(--shadow-1);
    display: flex;
    flex-direction: column;
  }
  .sheet .bar {
    background-color: var(--gray-80);
    flex-basis: 2em;
    flex-shrink: 0;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  /* MUI's IconButton is 40px with 8px of padding; mdc's is 48/12. */
  .sheet .bar :global(.mdc-icon-button) {
    width: 40px;
    height: 40px;
    padding: 8px;
  }
  .sheet .list {
    display: flex;
    flex-direction: column;
    flex-wrap: wrap;
    font-family: monospace;
    font-weight: bold;
    padding: 1em;
    overflow: auto;
    text-transform: uppercase;
  }
  .sheet p {
    margin-right: 1rem;
  }
</style>
