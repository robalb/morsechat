<script lang="ts">
  import discordUrl from '$assets/icons/discord.svg';
  import githubUrl from '$assets/icons/github.svg';
  import logoUrl from '$assets/logo.svg';

  let { class: className = '' }: { class?: string } = $props();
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
</div>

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
</style>
