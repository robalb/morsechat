<script lang="ts">
  import { tick } from 'svelte';

  import Dialog, { Actions, Content, Title } from '@smui/dialog';
  import IconButton from '@smui/icon-button';

  import Icon from '$lib/components/icon/Icon.svelte';
  import '../dialog/dialog.css';
  import BanButton from '../moderation/BanButton.svelte';
  import MuteButton from '../moderation/MuteButton.svelte';
  import WorldMap from './WorldMap.svelte';
  import { portal } from '$lib/utils/portal';
  import { userInfo } from '$lib/api/client';
  import { user as currentUser } from '$lib/state/session.svelte';
  import type { OnlineUser, UserProfile } from '$lib/state/types';

  let {
    open = $bindable(false),
    user = null,
  }: { open?: boolean; user?: OnlineUser | null } = $props();

  let isModerator = $derived(currentUser.ismoderator || currentUser.isadmin);
  let guest = $derived(!currentUser.authenticated && !user?.is_anonymous);

  let profile = $state<UserProfile | null>(null);

  /**
   * Whether that request is still in flight.
   *
   * The card is laid out for a profile from the moment it opens, not from the
   * moment the numbers arrive: the popup is otherwise a narrow two-line box for
   * as long as the request takes, and then jumps to 720px with a map in it. So
   * the profile block is rendered while loading too — empty, but taking the
   * room it will need — and a card that opens already the right size only fills
   * itself in.
   */
  let loading = $state(false);

  $effect(() => {
    const username = user?.username;
    if (!open || !username || !currentUser.authenticated) {
      profile = null;
      loading = false;
      return;
    }
    const controller = new AbortController();
    // the abort resolves the promise rather than rejecting it, and it resolves
    // a microtask after the run that replaced this one has set its own flag
    let cancelled = false;
    loading = true;
    userInfo(username, controller.signal).then((res) => {
      if (cancelled) return;
      loading = false;
      if (res.ok) profile = res.data;
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
  });

  /** "14 June 2023", the way the popup writes a joined date */
  function formatJoined(seconds: number): string {
    return new Date(seconds * 1000).toLocaleDateString(undefined, {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  /** the body of the card, which takes the focus when the dialog opens */
  let body: HTMLDivElement | null = $state(null);

  /** MUI mounts a dialog when it opens and unmounts it once it has finished
   * closing; mdc's lives in the dom from the start. Following MUI here is not
   * only faithful — it keeps a closed popup out of <body>, where the migration
   * harness would otherwise see an extra child of its own and lose track of
   * every structural path on the page.
   *
   * Two flags rather than one: <Dialog> reads its `open` prop from an effect
   * that runs before the one creating the mdc foundation, so a dialog that is
   * mounted already open never opens. It is mounted closed and opened on the
   * next tick instead. */
  let mounted = $state(false);
  let shown = $state(false);
  $effect(() => {
    if (open) {
      mounted = true;
      tick().then(() => {
        if (open) {
          shown = true;
        }
      });
    } else {
      shown = false;
    }
  });

  /** mdc has finished the closing animation: drop the markup, as MUI does, and
   * report the close to the parent — the scrim and escape routes out of the
   * dialog only tell us through this event. */
  function onClosed() {
    open = false;
    mounted = false;
  }
</script>

{#if mounted}
  <Dialog
    bind:open={shown}
    use={[portal]}
    onSMUIDialogOpened={() => body?.focus()}
    onSMUIDialogClosed={onClosed}
    class="mui-dialog {profile || loading || guest ? 'profile-dialog' : ''}"
    aria-labelledby="user-title"
  >
    <Title id="user-title">
      <IconButton
        aria-label="close"
        onclick={() => (open = false)}><Icon name="close" /></IconButton
      > User Information
    </Title>
    <Content>
      <div class="user" bind:this={body} tabindex="-1">
        {#if user?.is_anonymous}
          <p><strong>Callsign:</strong> {user?.callsign ?? ''}</p>
          <p>(Anonymous user, not logged in)</p>
        {:else}
          <div class="header">
            <div>
              <p class="callsign">{user?.callsign ?? ''}</p>
              <p class="username">{profile?.username || user?.username || ''}</p>
			  <p class="joined">{profile ? `Joined ${formatJoined(profile.registration_timestamp)}` : ''}</p>
            </div>
            {#if profile}
              <div class="stats">
                <p><strong>{profile.messages.toLocaleString()}</strong>{profile.messages === 1 ? 'message' : 'messages'}</p>
                <p><strong>{profile.messages ? profile.wpm : '–'}</strong>wpm</p>
              </div>
            {/if}
          </div>
          {#if guest}
            <p class="met">Create an account or login to view the statistics of this user.</p>
            <WorldMap />
          {:else if profile || loading}
            <p class="met">
              {#if profile}
                Met {profile.met_users.toLocaleString()} {profile.met_users === 1 ? 'user' : 'users'}, from
                {profile.met_countries.length.toLocaleString()} {profile.met_countries.length === 1 ? 'country' : 'countries'} around the world.
              {/if}
            </p>
            <!-- mounted empty: the map reserves its own height from its aspect
                 ratio, and starting the 140kB fetch now rather than when the
                 numbers land is the same drawing on screen sooner -->
            <WorldMap countries={profile?.met_countries ?? []} />
          {/if}
        {/if}
      </div>
    </Content>
    <Actions>
      {#if isModerator && !user?.is_anonymous}
        <BanButton
          variant="raised"
          class="button-error"
          username={user?.username ?? ''}
        >
          Ban
        </BanButton>
      {/if}
      {#if isModerator}
        <MuteButton variant="raised" callsign={user?.callsign ?? ''}>
          Mute
        </MuteButton>
      {/if}
    </Actions>
  </Dialog>
{/if}

<style>
  /* user.module.css */
  .user {
    margin: 1rem;
    --map-bleed: 40px;
  }
  .user:focus {
    outline: none;
  }
  .user p {
    margin: 16px 0;
  }

  .user .callsign {
    margin: 0;
    font-family: 'Courier New', Courier, monospace;
    font-size: 1.75rem;
    letter-spacing: 0.06em;
  }
  .user .username {
    margin: 0.15rem 0 0;
    color: var(--gray-95);
	overflow-wrap: anywhere;
  }
  .user .joined {
    margin: 0.75rem 0 0;
    font-size: 0.875rem;
    color: var(--gray-95);
    min-height: 1lh;
  }
  .user .header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
  }
  .user .stats {
    display: flex;
    gap: 0.75rem;
  }
  /* a material card: one elevation step above the dialog surface */
  .user .stats p {
    margin: 0;
    width: 5.5rem;
    aspect-ratio: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    background-color: rgba(255, 255, 255, 0.05);
    box-shadow:
      rgba(0, 0, 0, 0.2) 0px 2px 1px -1px,
      rgba(0, 0, 0, 0.14) 0px 1px 1px 0px,
      rgba(0, 0, 0, 0.12) 0px 1px 3px 0px;
    font-size: 0.875rem;
    color: var(--gray-95);
  }
  .user .stats strong {
    font-size: 1.75rem;
    color: var(--gray-105, #fff);
  }
  .user .met {
    margin: 1.75rem 0 2.75rem 0;
    min-height: 1lh;
  }
</style>
