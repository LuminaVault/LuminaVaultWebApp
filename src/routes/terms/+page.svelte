<script lang="ts">
	import { TERMS } from '$lib/brand/legal';
	import LegalPage from '$lib/components/legal/LegalPage.svelte';
</script>

<LegalPage document={TERMS} path="/terms" />
