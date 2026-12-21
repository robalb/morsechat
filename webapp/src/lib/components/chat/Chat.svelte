<script lang="ts">
  import Button, { Label } from '@smui/button';

  import ReportMessage from '../report/ReportMessage.svelte';
  import User from '../user/User.svelte';
  import { pwa, update } from '$lib/pwa/serviceWorker.svelte';
  import { chat, isTrainingChannel, setChannelByName } from '$lib/state/chat.svelte';
  import { api, retrySession, user } from '$lib/state/session.svelte';
  import type { OnlineUser } from '$lib/state/types';

  let {
    class: className = '',
    chatDomNode = $bindable(null),
  }: { class?: string; chatDomNode?: HTMLDivElement | null } = $props();

  /** the message whose report card is open, and the card's own open state */
  let dialogOpen = $state(false);
  let selectedMessage = $state<{
    signature: string;
    text: string;
    callsign: string;
    /** empty when the sender is anonymous */
    username: string;
  } | null>(null);

  /** the sender whose profile card is open, and that card's own open state */
  let profileOpen = $state(false);
  let profileUser = $state<OnlineUser | null>(null);

  /**
   * A click anywhere in the log, read back off the dom: the messages are not
   * this component's markup, so the paragraph that was hit is the only handle
   * on which message it was. Only the ones carrying a signature are
   * reportable — the system messages the socket writes have none.
   */
  function handleChatClick(e: MouseEvent) {
    const target = e.target as HTMLElement;
    if (target.tagName !== 'P' && target.tagName !== 'SPAN') {
      return;
    }
    const p = target.tagName === 'P' ? target : (target.parentNode as HTMLElement);
    const signature = p.getAttribute('data-signature');
    if (!signature) {
      return;
    }
    selectedMessage = {
      signature,
      text: p.innerText,
      callsign: p.getAttribute('data-callsign') ?? '',
      username: p.getAttribute('data-username') ?? '',
    };
    if (target === p.firstElementChild) viewProfile();
    else dialogOpen = true;
  }

  /**
   * Opens the profile card for the sender of the message the report card is
   * showing. Built from what the message carries rather than from the online
   * list: the sender may have left the channel since.
   */
  function viewProfile() {
    if (!selectedMessage) return;
    const { callsign, username } = selectedMessage;
    profileUser = {
      callsign,
      username,
      is_anonymous: !username,
      typing: false,
      allowSound: false,
    };
    profileOpen = true;
  }

  /** guards the retry button against a second click while a call is in flight */
  let retrying = $state(false);

  async function retry() {
    if (retrying) return;
    retrying = true;
    await retrySession();
    retrying = false;
  }

  let offline = $derived(api.loading && api.error === 'network_error');

  let randomChannel = $derived(
    chat.channels[Math.floor(Math.random() * chat.channels.length)].name,
  );
</script>

<div class="chat {className}">
  {#if pwa.updateAvailable}
    <div class="update" role="status">
      <span>A new version of Morsechat is ready</span>
      <Button onclick={update}><Label>reload</Label></Button>
    </div>
  {/if}
  {#if offline && !isTrainingChannel()}
    <div class="info">
      <h2>You are offline</h2>
      <p>You can practice offline, or try again to connect</p>
      <Button onclick={retry} disabled={retrying} variant="outlined">
        <Label>retry</Label>
      </Button>
    </div>
  {:else if api.loading && api.error.length > 0 && !offline}
    <div class="loading">
      <h2>Error: {api.error}</h2>
      <Button variant="outlined" onclick={retry} disabled={retrying}>
        <Label>retry</Label>
      </Button>
    </div>
  {:else if api.loading && !offline}
    <div class="loading">
      <h2>loading</h2>
    </div>
  {:else if chat.connectionStatus === 'connection denied'}
    <div class="info">
      <h2>Connection denied</h2>
      <p>This channel is for logged users only</p>
    </div>
  {:else if chat.connectionStatus === 'connection busy'}
    <div class="info">
      <h2>Channel busy</h2>
      <p>There are too many users connected to this channel</p>
      <p>
        Come back later, or <a href="/?channel={randomChannel}"
          >join another channel</a
        >
      </p>
    </div>
  {:else if chat.connectionStatus === 'connection failed'}
    <div class="info">
      <h2>Connection failed</h2>
      <p>The connection to this channel failed</p>
    </div>
  {:else}
    <!-- The log is a plain box that happens to hold clickable paragraphs; the
         click is delegated here because the paragraphs are written into it by
         the socket, not rendered by this component. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div
      bind:this={chatDomNode}
      onclick={handleChatClick}
      class="chatContent"
      class:showText={user.settings.show_readable}
      class:explain={user.settings.explain_prosigns}
      class:upper={user.settings.uppercase}
    ></div>
  {/if}
</div>
<ReportMessage
  bind:open={dialogOpen}
  data={selectedMessage}
  onViewProfile={viewProfile}
/>
<User bind:open={profileOpen} user={profileUser} />

<style>
  .chat {
    background-color: var(--gray-70);
    box-shadow: var(--shadow-1);
    display: flex;
    flex-direction: column;
  }

  .update {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.25rem 0.5rem 0.25rem 1rem;
    background: var(--blue-gradient);
    color: var(--gray-50);
  }
  .update :global(.mdc-button) {
    color: var(--gray-50);
  }

  .loading :global(.mdc-button),
  .info :global(.mdc-button) {
    color: var(--gray-105);
    --mdc-outlined-button-outline-color: rgba(255, 255, 255, 0.5);
  }

  .loading,
  .info {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    justify-content: center;
  }

  .chatContent {
    overflow-y: auto;
    overflow-x: hidden;
    flex: 1;
    min-height: 0;
    padding: 1rem;
    box-sizing: border-box;
  }
  /* Everything below .chatContent has to be :global. The messages are written
   * into this node by the socket code, so they never get svelte's scoping
   * class and a scoped selector would not reach them. */
  .chatContent :global(p) {
    white-space: pre-wrap;
    color: var(--gray-95);
    line-height: 1.6;
    margin-inline: -0.5rem;
    padding-inline: 0.5rem;
    border-radius: 4px;
  }
  .chatContent :global(p[data-signature]:hover) {
    background-color: rgba(255, 255, 255, 0.05);
    cursor: pointer;
  }
  @media (hover: hover) {
    .chatContent :global(p[data-signature]) {
      position: relative;
      padding-right: 2rem;
    }
    .chatContent :global(p[data-signature]:hover::after) {
      content: '';
      position: absolute;
      right: 0.5rem;
      top: 0.3em;
      width: 1em;
      height: 1em;
      background-color: currentColor;
      mask: url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='M14.4 6L14 4H5v17h2v-7h5.6l.4 2h7V6z'/></svg>") center / contain no-repeat;
      opacity: 0.6;
    }
  }

  .chatContent :global(p > span:nth-child(1)) {
    margin-right: 1rem;
    color: var(--blue-2);
  }
  .chatContent :global(p[data-signature] > span:nth-child(1):hover) {
    text-decoration: underline 1px white;
  }

  .chatContent :global(p > span:nth-child(2)) {
    display: inline;
    color: white;
  }
  .chatContent :global(p > span:nth-child(3)) {
    display: none;
    color: white;
    text-transform: lowercase;
  }
  .chatContent.upper :global(p > span:nth-child(3)) {
    text-transform: uppercase;
  }
  .chatContent.showText :global(p > span:nth-child(2)) {
    display: none;
  }
  .chatContent.showText :global(p > span:nth-child(3)) {
    display: inline;
  }
</style>
