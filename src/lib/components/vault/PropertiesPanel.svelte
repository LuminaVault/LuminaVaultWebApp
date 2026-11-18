<script lang="ts">
	/**
	 * Backlog E8.4: a note's properties (its frontmatter) above the note.
	 * Each edit is one `PATCH /v1/vault/properties` with `If-Match` of the
	 * version on screen; the server rewrites only that key's line. A 412 means
	 * the note changed elsewhere: the page reloads it and says so.
	 */
	import { Plus, X } from '@lucide/svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { isAPIError, apiErrorMessage } from '#lib/api/errors.js';
	import type { VaultFile } from '#lib/parity/types.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { NoteConflictError } from '#lib/vault/editor.js';
	import {
		formatValue,
		inputValue,
		parseInput,
		patchProperties,
		PropertyRefusedError,
		propertyNames,
		safeHref,
		type PropertyType,
		type PropertyTypes,
		type PropertyValue
	} from '#lib/vault/properties.js';

	interface Props {
		file: VaultFile;
		types: PropertyTypes;
		/** The server saved a change; `file` is the new row. */
		onUpdated: (file: VaultFile) => void;
		/** The note changed elsewhere; the page should reload it. */
		onConflict: () => void;
	}

	let { file, types, onUpdated, onConflict }: Props = $props();

	let editing = $state<string | null>(null);
	let draft = $state<string | number>('');
	let saving = $state(false);
	let error = $state<string | null>(null);
	let adding = $state(false);
	let newName = $state('');
	let newValue = $state('');

	const names = $derived(propertyNames(file));
	const readOnly = $derived(Boolean(file.propertiesError));

	function inputType(type: PropertyType): string {
		return (
			(
				{ number: 'number', date: 'date', datetime: 'datetime-local', url: 'url' } as Record<
					string,
					string
				>
			)[type] ?? 'text'
		);
	}

	function startEdit(name: string) {
		if (readOnly || saving) return;
		error = null;
		editing = name;
		draft = inputValue(file.properties?.[name], types.typeOf(name));
	}

	async function send(change: { set?: Record<string, PropertyValue>; unset?: string[] }) {
		saving = true;
		error = null;
		try {
			const saved = await patchProperties(session.api, file.path, change, file.sha256 ?? null);
			editing = null;
			adding = false;
			newName = '';
			newValue = '';
			onUpdated(saved);
		} catch (err) {
			if (err instanceof NoteConflictError) {
				editing = null;
				error = 'This note changed somewhere else. It has been reloaded; try again.';
				onConflict();
			} else if (err instanceof PropertyRefusedError) {
				error = err.message;
			} else {
				error = isAPIError(err) ? apiErrorMessage(err) : 'Could not save the property.';
			}
		} finally {
			saving = false;
		}
	}

	function commit(name: string) {
		const parsed = parseInput(draft, types.typeOf(name));
		if (!parsed.ok) {
			error = parsed.error;
			return;
		}
		const before = inputValue(file.properties?.[name], types.typeOf(name));
		if (String(draft).trim() === before.trim()) {
			editing = null;
			return;
		}
		void send({ set: { [name]: parsed.value } });
	}

	function keydown(event: KeyboardEvent, name: string) {
		if (event.key === 'Enter') {
			event.preventDefault();
			commit(name);
		} else if (event.key === 'Escape') {
			editing = null;
			error = null;
		}
	}

	function addProperty(event: SubmitEvent) {
		event.preventDefault();
		const name = newName.trim();
		if (!name) {
			error = 'Name the property.';
			return;
		}
		if (names.some((n) => n.toLowerCase() === name.toLowerCase())) {
			error = `This note already has “${name}”.`;
			return;
		}
		const parsed = parseInput(newValue, types.typeOf(name));
		if (!parsed.ok) {
			error = parsed.error;
			return;
		}
		void send({ set: { [name]: parsed.value } });
	}
</script>

<section
	class="border-border/70 mb-4 rounded-md border px-3 py-2"
	aria-label="Properties"
	data-testid="properties-panel"
>
	{#if file.propertiesError}
		<p class="text-destructive mb-2 text-xs" role="alert">
			This note’s properties can’t be read: {file.propertiesError}. Fix the block at the top of the
			note in the editor.
		</p>
	{/if}

	{#if names.length === 0 && !adding && !readOnly}
		<p class="text-muted-foreground text-xs">No properties.</p>
	{/if}

	<dl class="grid grid-cols-[minmax(6rem,10rem)_1fr] items-center gap-x-3 gap-y-1 text-sm">
		{#each names as name (name)}
			{@const type = types.typeOf(name)}
			{@const value = file.properties?.[name]}
			<dt class="text-muted-foreground truncate text-xs" title={name}>{name}</dt>
			<dd class="group flex min-w-0 items-center gap-1">
				{#if type === 'checkbox' && (typeof value === 'boolean' || value === null)}
					<input
						type="checkbox"
						class="size-4"
						aria-label={name}
						checked={value === true}
						disabled={readOnly || saving}
						onchange={(event) => void send({ set: { [name]: event.currentTarget.checked } })}
					/>
				{:else if editing === name}
					{#if type === 'select' && types.options(name).length > 0}
						<select
							class="border-input bg-background h-7 rounded-md border px-2 text-sm"
							aria-label={name}
							bind:value={draft}
							onchange={() => commit(name)}
							onkeydown={(event) => keydown(event, name)}
							disabled={saving}
						>
							<option value="">—</option>
							{#each types.options(name) as option (option)}
								<option value={option}>{option}</option>
							{/each}
						</select>
					{:else}
						<Input
							class="h-7 text-sm"
							type={inputType(type)}
							aria-label={name}
							placeholder={type === 'multiselect' ? 'a, b, c' : ''}
							bind:value={draft}
							autofocus
							disabled={saving}
							onkeydown={(event: KeyboardEvent) => keydown(event, name)}
							onblur={() => editing === name && commit(name)}
						/>
					{/if}
				{:else}
					<button
						type="button"
						class="hover:bg-muted/40 min-w-0 flex-1 truncate rounded px-1 py-0.5 text-left {readOnly
							? 'cursor-default'
							: ''}"
						aria-label="Edit {name}"
						disabled={readOnly}
						onclick={() => startEdit(name)}
					>
						{#if value === null || value === undefined || (Array.isArray(value) && value.length === 0)}
							<span class="text-muted-foreground">Empty</span>
						{:else if type === 'url' && safeHref(value)}
							<span class="text-primary underline">{formatValue(value, type)}</span>
						{:else if Array.isArray(value)}
							{#each value as item, index (index)}
								<span class="bg-muted mr-1 rounded px-1.5 py-0.5 text-xs"
									>{formatValue(item, 'text')}</span
								>
							{/each}
						{:else}
							{formatValue(value, type)}
						{/if}
					</button>
					{#if type === 'url' && safeHref(value)}
						<a
							class="text-muted-foreground text-xs underline"
							href={safeHref(value)}
							target="_blank"
							rel="noopener noreferrer">Open</a
						>
					{/if}
				{/if}
				{#if !readOnly}
					<button
						type="button"
						class="text-muted-foreground hover:text-destructive rounded p-0.5 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
						aria-label="Remove {name}"
						disabled={saving}
						onclick={() => void send({ unset: [name] })}
					>
						<X class="size-3.5" />
					</button>
				{/if}
			</dd>
		{/each}
	</dl>

	{#if !readOnly}
		{#if adding}
			<form class="mt-2 flex flex-wrap items-center gap-2" onsubmit={addProperty}>
				<Input
					class="h-7 w-36 text-sm"
					aria-label="New property name"
					placeholder="Name"
					bind:value={newName}
					disabled={saving}
				/>
				<Input
					class="h-7 min-w-0 flex-1 text-sm"
					aria-label="New property value"
					placeholder="Value"
					bind:value={newValue}
					disabled={saving}
				/>
				<Button size="sm" type="submit" disabled={saving}>Add</Button>
				<Button
					size="sm"
					variant="ghost"
					type="button"
					onclick={() => {
						adding = false;
						error = null;
					}}>Cancel</Button
				>
			</form>
		{:else}
			<Button
				variant="ghost"
				size="sm"
				class="text-muted-foreground mt-1 h-7 gap-1 px-1"
				onclick={() => {
					adding = true;
					error = null;
				}}
			>
				<Plus class="size-3.5" />
				Add property
			</Button>
		{/if}
	{/if}

	{#if error}
		<p class="text-destructive mt-1 text-xs" role="alert">{error}</p>
	{/if}
</section>
