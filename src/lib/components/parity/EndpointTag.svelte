<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';

	let { path }: { path: string } = $props();
</script>

<Badge variant="outline" class="border-primary/30 font-mono text-[0.7rem] text-primary">
	{path}
</Badge>
