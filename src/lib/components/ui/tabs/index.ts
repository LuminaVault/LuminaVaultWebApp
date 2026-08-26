import Root from './tabs.svelte';
import Content from './tabs-content.svelte';
import List, { tabsListVariants, type TabsListVariant } from './tabs-list.svelte';
import Trigger, { tabsTriggerClass } from './tabs-trigger.svelte';
import RouteTabs, { type RouteTab } from './route-tabs.svelte';

export {
	Root,
	Content,
	List,
	Trigger,
	RouteTabs,
	tabsListVariants,
	tabsTriggerClass,
	type TabsListVariant,
	type RouteTab,
	//
	Root as Tabs,
	Content as TabsContent,
	List as TabsList,
	Trigger as TabsTrigger
};
