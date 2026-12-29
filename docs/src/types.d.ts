declare module "*.png" {
	const src: string;
	export default src;
}

declare module "*.jpg" {
	const src: string;
	export default src;
}

declare module "*.jpeg" {
	const src: string;
	export default src;
}

declare module "*.webp" {
	const src: string;
	export default src;
}

declare module "*.svg" {
	import type { ComponentType, SVGProps } from "react";
	const Component: ComponentType<SVGProps<SVGSVGElement>>;
	export default Component;
}
