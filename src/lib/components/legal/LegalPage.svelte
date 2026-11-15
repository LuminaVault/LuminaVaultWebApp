<script lang="ts">
	import { resolve } from '$app/paths';
	import { BRAND, LEGAL_LINKS } from '#lib/brand/copy.js';
	import { LEGAL, type LegalDocument } from '#lib/brand/legal.js';
	import LandingNav from '#lib/components/landing/LandingNav.svelte';
	import LandingFooter from '#lib/components/landing/LandingFooter.svelte';

	let { document, path }: { document: LegalDocument; path: '/privacy' | '/terms' | '/support' } =
		$props();

	const effective = new Date(`${LEGAL.effectiveDate}T00:00:00Z`).toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC'
	});
	// Support links to the Privacy Policy; Privacy and Terms link to each other.
	const sibling = LEGAL_LINKS.find((link) => link.href !== path && link.href !== '/support');
</script>

<svelte:head>
	<title>{document.title} — {BRAND.name}</title>
	<meta name="description" content={document.summary} />
	<meta property="og:title" content="{document.title} — {BRAND.name}" />
	<meta property="og:description" content={document.summary} />
	<meta property="og:type" content="article" />
	<meta name="robots" content="index, follow" />
</svelte:head>

<div class="lv-aurora-bg min-h-dvh text-foreground">
	<LandingNav showSections={false} />
	<main class="mx-auto max-w-2xl px-4 pt-16 pb-24 sm:px-6">
		<header>
			<h1 class="lv-display text-3xl font-semibold text-balance sm:text-4xl">{document.title}</h1>
			<p class="mt-4 text-lg text-muted-foreground">{document.summary}</p>
			<p class="mt-3 text-sm text-muted-foreground">
				Effective {effective}.
				{#if sibling}
					See also the <a href={resolve(sibling.href)} class="underline hover:text-foreground"
						>{sibling.label === 'Privacy' ? 'Privacy Policy' : 'Terms of Service'}</a
					>.
				{/if}
			</p>
		</header>

		<nav class="mt-10" aria-label="On this page">
			<ol class="flex flex-col gap-1.5 text-sm text-muted-foreground">
				{#each document.sections as section, index (section.heading)}
					<li>
						<a
							href="#{section.id ?? `section-${index + 1}`}"
							class="hover:text-foreground hover:underline">{section.heading}</a
						>
					</li>
				{/each}
			</ol>
		</nav>

		<hr class="lv-vault-seam my-10" />

		<div class="flex flex-col gap-10">
			{#each document.sections as section, index (section.heading)}
				<section id={section.id ?? `section-${index + 1}`} class="scroll-mt-20">
					<h2 class="lv-display text-xl font-semibold">{section.heading}</h2>
					{#each section.paragraphs ?? [] as paragraph (paragraph)}
						<p class="mt-3 leading-relaxed text-muted-foreground">{paragraph}</p>
					{/each}
					{#if section.bullets}
						<ul
							class="mt-3 flex list-disc flex-col gap-2 pl-5 leading-relaxed text-muted-foreground"
						>
							{#each section.bullets as bullet (bullet)}
								<li>{bullet}</li>
							{/each}
						</ul>
					{/if}
					{#each section.after ?? [] as paragraph (paragraph)}
						<p class="mt-3 leading-relaxed text-muted-foreground">{paragraph}</p>
					{/each}
				</section>
			{/each}
		</div>
	</main>
	<LandingFooter />
</div>
