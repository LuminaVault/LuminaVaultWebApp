<script lang="ts">
	/**
	 * Backlog E8.4 part 2: rows of `POST /v1/vault/query` as a table. The first
	 * column is the note (a link that opens it); every other column is one
	 * property. Click a cell to edit it; the page sends the PATCH. A header's
	 * menu sorts, groups, hides, moves and changes the column's type. The server
	 * orders rows by the group first, so a group header goes wherever its key
	 * changes.
	 */
	import { resolve } from '$app/paths';
	import { ArrowDown, ArrowUp, ChevronDown } from '@lucide/svelte';
	import {
		formatValue,
		inputValue,
		parseInput,
		PROPERTY_TYPES,
		safeHref,
		type PropertyType,
		type PropertyValue
	} from '#lib/vault/properties.js';
	import {
		groupCount,
		groupKey,
		groupLabel,
		noteName,
		sortDir,
		typeIsFixed,
		type Column,
		type QueryGroup,
		type QueryRow,
		type QuerySort
	} from '#lib/vault/table.js';

	interface Props {
		columns: Column[];
		rows: QueryRow[];
		sort: QuerySort[];
		group: string | null;
		groups?: QueryGroup[];
		/** Paths with a save in flight. */
		saving: ReadonlySet<string>;
		onSort: (name: string) => void;
		onGroup: (name: string | null) => void;
		onHide: (name: string) => void;
		onMove: (name: string, by: -1 | 1) => void;
		onChangeType: (name: string, type: PropertyType) => void;
		/** Save one cell; resolves when the server answered (either way). */
		onEdit: (row: QueryRow, name: string, value: PropertyValue) => Promise<void>;
		/** A value that can't be sent for its type. */
		onInvalid: (message: string) => void;
	}

	let {
		columns,
		rows,
		sort,
		group,
		groups,
		saving,
		onSort,
		onGroup,
		onHide,
		onMove,
		onChangeType,
		onEdit,
		onInvalid
	}: Props = $props();

	let editing = $state<{ path: string; name: string } | null>(null);
	let draft = $state<string | number>('');
	let menuFor = $state<string | null>(null);

	const groupColumn = $derived(group ? columns.find((c) => c.name === group) : undefined);
	const groupType = $derived<PropertyType>(groupColumn?.type ?? 'text');

	function isEditing(row: QueryRow, name: string): boolean {
		return editing?.path === row.file.path && editing.name === name;
	}

	function startEdit(row: QueryRow, column: Column) {
		if (saving.has(row.file.path) || row.file.propertiesError) return;
		menuFor = null;
		editing = { path: row.file.path, name: column.name };
		draft = inputValue(row.properties[column.name], column.type);
	}

	function commit(row: QueryRow, column: Column) {
		if (!isEditing(row, column.name)) return;
		const parsed = parseInput(draft, column.type);
		if (!parsed.ok) {
			onInvalid(parsed.error);
			return;
		}
		editing = null;
		if (String(draft).trim() === inputValue(row.properties[column.name], column.type).trim())
			return;
		void onEdit(row, column.name, parsed.value);
	}

	function keydown(event: KeyboardEvent, row: QueryRow, column: Column) {
		if (event.key === 'Enter') {
			event.preventDefault();
			commit(row, column);
		} else if (event.key === 'Escape') {
			editing = null;
		}
	}

	function inputType(type: PropertyType): string {
		if (type === 'number') return 'number';
		if (type === 'date') return 'date';
		if (type === 'datetime') return 'datetime-local';
		if (type === 'url') return 'url';
		return 'text';
	}

	/** Header row for a group, where the row's group key differs from the one above. */
	function startsGroup(index: number): boolean {
		if (!group) return false;
		if (index === 0) return true;
		return (
			groupKey(rows[index].properties[group], groupType) !==
			groupKey(rows[index - 1].properties[group], groupType)
		);
	}

	function closeMenu(event: KeyboardEvent) {
		if (event.key === 'Escape') menuFor = null;
	}
</script>

<svelte:window onkeydown={closeMenu} />

<div class="border-border/70 overflow-x-auto rounded-lg border" data-testid="property-table">
	<table class="w-full min-w-max border-collapse text-sm">
		<thead class="bg-muted/30 text-muted-foreground text-left text-xs">
			<tr>
				<th class="border-border/70 sticky left-0 z-10 border-b bg-inherit px-3 py-2 font-medium"
					>Note</th
				>
				{#each columns as column, index (column.name)}
					{@const dir = sortDir(sort, column.name)}
					<th
						class="border-border/70 relative border-b px-2 py-1 font-medium"
						style={column.width ? `width: ${column.width}px` : undefined}
						aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : undefined}
					>
						<button
							type="button"
							class="hover:bg-muted/60 flex items-center gap-1 rounded px-1 py-1"
							aria-haspopup="menu"
							aria-expanded={menuFor === column.name}
							aria-label="{column.name} column menu"
							onclick={() => (menuFor = menuFor === column.name ? null : column.name)}
						>
							<span class="truncate">{column.name}</span>
							{#if dir === 'asc'}<ArrowUp class="size-3" />{/if}
							{#if dir === 'desc'}<ArrowDown class="size-3" />{/if}
							<ChevronDown class="size-3 opacity-60" />
						</button>
						{#if menuFor === column.name}
							<div
								class="bg-popover text-popover-foreground border-border absolute top-full left-0 z-20 mt-1 w-52 rounded-md border p-1 text-sm font-normal shadow-md"
								role="menu"
								aria-label="{column.name} column"
							>
								<button
									type="button"
									role="menuitem"
									class="hover:bg-muted w-full rounded px-2 py-1 text-left"
									onclick={() => {
										menuFor = null;
										onSort(column.name);
									}}
								>
									{dir === null
										? 'Sort ascending'
										: dir === 'asc'
											? 'Sort descending'
											: 'Clear sort'}
								</button>
								<button
									type="button"
									role="menuitem"
									class="hover:bg-muted w-full rounded px-2 py-1 text-left"
									onclick={() => {
										menuFor = null;
										onGroup(group === column.name ? null : column.name);
									}}
								>
									{group === column.name ? 'Stop grouping' : 'Group by this'}
								</button>
								<button
									type="button"
									role="menuitem"
									class="hover:bg-muted w-full rounded px-2 py-1 text-left disabled:opacity-40"
									disabled={index === 0}
									onclick={() => {
										menuFor = null;
										onMove(column.name, -1);
									}}>Move left</button
								>
								<button
									type="button"
									role="menuitem"
									class="hover:bg-muted w-full rounded px-2 py-1 text-left disabled:opacity-40"
									disabled={index === columns.length - 1}
									onclick={() => {
										menuFor = null;
										onMove(column.name, 1);
									}}>Move right</button
								>
								<button
									type="button"
									role="menuitem"
									class="hover:bg-muted w-full rounded px-2 py-1 text-left"
									onclick={() => {
										menuFor = null;
										onHide(column.name);
									}}>Hide</button
								>
								<label class="text-muted-foreground mt-1 block border-t px-2 pt-2 text-xs">
									Type
									<select
										class="border-input bg-background text-foreground mt-1 block h-7 w-full rounded-md border px-1 text-sm"
										aria-label="{column.name} type"
										value={column.type}
										disabled={typeIsFixed(column.name)}
										onchange={(event) => {
											menuFor = null;
											const type = PROPERTY_TYPES.find((t) => t === event.currentTarget.value);
											if (type && type !== column.type) onChangeType(column.name, type);
										}}
									>
										{#each PROPERTY_TYPES as type (type)}
											<option value={type}>{type}</option>
										{/each}
									</select>
								</label>
							</div>
						{/if}
					</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each rows as row, index (row.file.id)}
				{#if group && startsGroup(index)}
					{@const value = row.properties[group]}
					{@const count = groupCount(groups, value, groupType)}
					<tr class="bg-muted/20" data-testid="group-header">
						<th
							colspan={columns.length + 1}
							class="border-border/70 border-b px-3 py-1.5 text-left text-xs font-medium"
						>
							{groupLabel(value, groupType)}
							{#if count !== null}<span class="text-muted-foreground ml-1">{count}</span>{/if}
						</th>
					</tr>
				{/if}
				<tr class="hover:bg-muted/10 {saving.has(row.file.path) ? 'opacity-60' : ''}">
					<td class="border-border/50 sticky left-0 z-10 max-w-64 border-b bg-inherit px-3 py-1.5">
						<a
							class="hover:text-primary block truncate font-medium"
							href="{resolve('vault')}?path={encodeURIComponent(row.file.path)}"
							title={row.file.path}>{noteName(row.file.path)}</a
						>
					</td>
					{#each columns as column (column.name)}
						{@const value = row.properties[column.name]}
						<td class="border-border/50 border-b px-2 py-1 align-middle">
							{#if column.type === 'checkbox' && (typeof value === 'boolean' || value === undefined || value === null)}
								<input
									type="checkbox"
									class="size-4"
									aria-label="{column.name} of {noteName(row.file.path)}"
									checked={value === true}
									disabled={saving.has(row.file.path) || Boolean(row.file.propertiesError)}
									onchange={(event) => void onEdit(row, column.name, event.currentTarget.checked)}
								/>
							{:else if isEditing(row, column.name)}
								{#if column.type === 'select' && column.options.length > 0}
									<select
										class="border-input bg-background h-7 rounded-md border px-1 text-sm"
										aria-label="{column.name} of {noteName(row.file.path)}"
										bind:value={draft}
										onchange={() => commit(row, column)}
										onkeydown={(event) => keydown(event, row, column)}
										onblur={() => (editing = null)}
									>
										<option value="">—</option>
										{#each column.options as option (option)}
											<option value={option}>{option}</option>
										{/each}
									</select>
								{:else}
									<!-- svelte-ignore a11y_autofocus -->
									<input
										class="border-input bg-background h-7 w-full min-w-32 rounded-md border px-2 text-sm"
										type={inputType(column.type)}
										aria-label="{column.name} of {noteName(row.file.path)}"
										placeholder={column.type === 'multiselect' ? 'a, b, c' : ''}
										bind:value={draft}
										autofocus
										onkeydown={(event) => keydown(event, row, column)}
										onblur={() => commit(row, column)}
									/>
								{/if}
							{:else}
								<button
									type="button"
									class="hover:bg-muted/40 block min-h-7 w-full truncate rounded px-1 text-left"
									aria-label="Edit {column.name} of {noteName(row.file.path)}"
									disabled={Boolean(row.file.propertiesError)}
									title={row.file.propertiesError ?? undefined}
									onclick={() => startEdit(row, column)}
								>
									{#if Array.isArray(value)}
										{#each value as item, i (i)}
											<span class="bg-muted mr-1 rounded px-1.5 py-0.5 text-xs"
												>{formatValue(item, 'text')}</span
											>
										{/each}
									{:else if column.type === 'url' && safeHref(value)}
										<span class="text-primary underline">{formatValue(value, column.type)}</span>
									{:else}
										{formatValue(value, column.type)}
									{/if}
								</button>
							{/if}
						</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</div>
