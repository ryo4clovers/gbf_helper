import * as TabsPrimitive from "@radix-ui/react-tabs";
import * as React from "react";
import type { ComponentProps } from "react";

function Tabs(props: ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" {...props} />;
}

type TabsListProps = ComponentProps<typeof TabsPrimitive.List> & {
  variant?: "default" | "browser" | "line";
};

function TabsList({ variant = "default", ...props }: TabsListProps) {
  return <TabsPrimitive.List data-slot="tabs-list" data-variant={variant} {...props} />;
}

function TabsTrigger(props: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return <TabsPrimitive.Trigger data-slot="tabs-trigger" {...props} />;
}

function TabsContent(props: ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content data-slot="tabs-content" {...props} />;
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
