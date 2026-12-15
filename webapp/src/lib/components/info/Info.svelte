<script lang="ts">
  import Button, { Label } from '@smui/button';
  import Dialog, { Content, Title } from '@smui/dialog';
  import IconButton from '@smui/icon-button';

  import discordUrl from '$assets/icons/discord.svg';
  import githubUrl from '$assets/icons/github.svg';
  import logoUrl from '$assets/logo.svg';
  import Icon from '$lib/components/icon/Icon.svelte';
  import '../dialog/dialog.css';
  import { install, promptInstall } from '$lib/pwa/install.svelte';
  import { portal } from '$lib/utils/portal';

  let { class: className = '' }: { class?: string } = $props();

  let open = $state(false);
</script>

<div class="info {className}">
  <h3><img src={logoUrl} alt="" />Morsechat</h3>
  <p>This is an online morsecode chat</p>
  <p>
    Press the spacebar or the key at the bottom of the screen to transmit a dot, hold it longer
	to transmit a dash. <br/>
	Combine dots and dashes to create messages.
  </p>
  <p>
    Join the discord community for help, or to participate in the development.
  </p>
  <a href="https://discord.gg/XtK8GPyNq" title="discord">
    <img src={discordUrl} alt="discord" />
  </a>
  <a href="https://github.com/robalb/morsechat" title="github">
    <img src={githubUrl} alt="github" />
  </a>
  {#if install.method }
	<p><br/><br/>You can install this website as an app,
		to keep training even when offline</p>
    <Button
      variant="outlined"
      class="button-small"
      onclick={() => (install.method === 'prompt' ? promptInstall() : (open = true))}
    >
      <Icon name="install_desktop" />
      <Label>Install app</Label>
    </Button>
  {/if}

</div>

<Dialog bind:open use={[portal]} class="mui-dialog" aria-labelledby="install-title">
  <Title id="install-title">
    <IconButton aria-label="close" onclick={() => (open = false)}><Icon name="close" /></IconButton> Install Morsechat
  </Title>
  <Content>
    <div class="install-intro">
      <img class="app-icon" src="/apple-touch-icon.png" alt="" />
	<p>Your browser can transform this website into an App. If you follow the instructions below,
			morse chat will get its own Icon on the home screen of your device, and will work even when you are offline.
			</p>
    </div>
    {#if install.method === 'ios'}
      <p class="install-steps">
        Tap <span class="step"><Icon name="ios_share" />Share</span> in your browser, then
        <span class="step"><Icon name="add_box" />Add to Home Screen</span>
      </p>
    {:else if install.method === 'safari-mac'}
      <p class="install-steps">
        In the menu bar, choose
        <span class="path"><span class="step">File</span> › <span class="step">Add to Dock</span></span>
      </p>
    {:else if install.method === 'firefox-android'}
      <p class="install-steps">
        Open the browser menu <span class="step"><Icon name="more_vert" /></span>, then choose
        <span class="step">Add to Home screen</span>
      </p>
    {/if}
  </Content>
</Dialog>

<style>
  .info {
    padding-left: 1.5em;
    -webkit-font-smoothing: antialiased;
  }
  .info :global(h1) {
    font-size: 2.5em;
    margin: 15px 0;
    display: inline;
    background-color: var(--blue);
    background-image: var(--blue-gradient);
    background-size: 100%;
    background-clip: text;
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
  }
  .info h3 {
    margin: 2rem 0;
  }
  .info h3 {
    display: flex;
    align-items: center;
    gap: 0.5em;
    font-size: 1.25rem;
    font-weight: normal;
  }
  .info h3 img {
    height: 1.2em;
  }
  .info a {
    margin-top: 1em;
    margin-right: 1em;
    display: inline-block;
  }
  .install-intro {
    display: flex;
    align-items: center;
    gap: 1rem;
  }
  .app-icon {
    flex: none;
    width: 56px;
    height: 56px;
    clip-path: path('M0 28C0 5.6 5.6 0 28 0s28 5.6 28 28-5.6 28-28 28S0 50.4 0 28z');
  }
  .install-steps {
    margin: 0;
    line-height: 2;
  }
  .step {
    display: inline-flex;
    align-items: center;
    gap: 0.3em;
    padding: 0 0.5em;
    border-radius: 4px;
    background: rgba(255, 255, 255, 0.12);
    height: 1.6em;
    vertical-align: middle;
    font-weight: 500;
    white-space: nowrap;
  }
  .path {
    white-space: nowrap;
  }
  .step :global(svg) {
    font-size: 1.15em;
  }
</style>
