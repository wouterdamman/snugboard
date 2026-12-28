<svelte:options customElement={{
  tag: 'room-tile-svelte',
  shadow: 'open',
  props: { name: {}, icon: {}, on: { type: 'Boolean' }, temperature: {} },
}} />

<script>
  import { formatTemperature } from '../../format.js';
  import { TILE_CSS } from '../style.css.js';

  let { name = '', icon = '', on = $bindable(false), temperature = null } = $props();

  function toggle() {
    on = !on;
  }
</script>

<svelte:element this="style">{TILE_CSS}</svelte:element>
<button type="button" aria-label={name} aria-pressed={String(on)} class:on onclick={toggle}>
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon}></path></svg>
  <span class="name">{name}</span>
  <span class="temp">{formatTemperature(temperature)}</span>
</button>
