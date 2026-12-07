<script lang="ts">
  import Select, { Option } from '@smui/select';

  import { chat } from '$lib/state/chat.svelte';
</script>

<!-- outlined, like MUI's <Select /> default; SMUI's is the standard variant,
     which drew a bare underline instead of the box. -->
<!-- menu$fixed: SMUI keeps the menu inside the select, and the select is
     inside a header that is `overflow: hidden` — that is, a scroll container.
     Opening the menu moves focus to an item 400px down, and the browser
     scrolls the header to reveal it, carrying every other element out of
     sight. A fixed surface is neither clipped by the header nor part of what
     it can scroll. MUI has no such problem: it portals its menu to <body>. -->
<Select
  class="channel-select"
  variant="outlined"
  menu$fixed
  menu$class="channel-menu"
  bind:value={chat.channel}
  noLabel
>
  {#each chat.channels as { ch, name } (ch)}
    <Option value={ch}>{name}</Option>
  {/each}
</Select>

<style>
  /* mdc pins a select to 200px; MUI's sizes to its value, which is what keeps
     the channel name next to its arrow instead of a gap away from it. */
  :global(.mdc-select.channel-select),
  :global(.mdc-select.channel-select .mdc-select__anchor) {
    width: auto;
    /* auto width plus a flex parent means the channel name is the first thing
       squeezed out when the bar gets crowded — a moderator on a phone loses it
       entirely. min-content keeps the value and its arrow intact. */
    min-width: min-content;
    flex-shrink: 0;
  }
  :global(.mdc-select.channel-select) {
    --mdc-outlined-select-outline-color: rgba(255, 255, 255, 0.23);
  }
  :global(.mdc-select.channel-select .mdc-select__selected-text) {
    color: var(--gray-105);
  }
  /* SMUI hardcodes fullWidth on a select's menu, which is `width: 100%`. Once
     the surface is fixed that resolves against the viewport, not the select,
     so the menu came out 1468px wide. Shrink it to its items, as MUI's is. */
  :global(.mdc-menu-surface.channel-menu) {
    width: auto;
  }
</style>
