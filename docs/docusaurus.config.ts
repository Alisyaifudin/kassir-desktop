import { themes as prismThemes } from "prism-react-renderer";
import type { Config } from "@docusaurus/types";
import type * as Preset from "@docusaurus/preset-classic";

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

const config: Config = {
	title: "Kassir",
	tagline: "Aplikasi kasir desktop offline-first untuk toko: penjualan, stok, laporan, dan sinkronisasi",
	favicon: "img/favicon.ico",

	// Future flags, see https://docusaurus.io/docs/api/docusaurus-config#future
	future: {
		v4: true, // Improve compatibility with the upcoming Docusaurus v4
	},

	// Set the production url of your site here
	url: "https://alisyaifudin.github.io",
	// Set the /<baseUrl>/ pathname under which your site is served
	baseUrl: "/kassir-desktop/",

	// GitHub pages deployment config.
	organizationName: "Alisyaifudin",
	projectName: "kassir-desktop",

	onBrokenLinks: "throw",
	onBrokenMarkdownLinks: "warn",

	i18n: {
		defaultLocale: "id",
		locales: ["id"],
	},
	plugins: ["./src/plugins/tailwind-config.js"],

	presets: [
		[
			"classic",
			{
				docs: {
					sidebarPath: "./sidebars.ts",
				},
				blog: {
					showReadingTime: true,
					feedOptions: {
						type: ["rss", "atom"],
						xslt: true,
					},
					onInlineTags: "warn",
					onInlineAuthors: "warn",
					onUntruncatedBlogPosts: "warn",
				},
				theme: {
					customCss: "./src/css/custom.css",
				},
			} satisfies Preset.Options,
		],
	],

	themeConfig: {
		colorMode: {
			defaultMode: "light",
			respectPrefersColorScheme: true,
		},
		navbar: {
			title: "Kassir",
			logo: {
				alt: "Kassir Logo",
				src: "img/logo.svg",
			},
			items: [
				{
					type: "docSidebar",
					sidebarId: "tutorialSidebar",
					position: "left",
					label: "Dokumentasi",
				},
				{ to: "/blog", label: "Blog", position: "left" },
				{
					href: "https://github.com/Alisyaifudin/kassir-desktop",
					label: "GitHub",
					position: "right",
				},
			],
		},
		footer: {
			style: "dark",
			links: [
				{
					title: "Dokumentasi",
					items: [
						{
							label: "Selayang Pandang",
							to: "/docs/intro",
						},
						{
							label: "Instalasi",
							to: "/docs/install",
						},
						{
							label: "Arsitektur",
							to: "/docs/architecture",
						},
					],
				},
				{
					title: "Kontak",
					items: [
						{
							label: "Facebook",
							href: "https://facebook.com/alisyaifudin2",
						},
						{
							label: "Twitter",
							href: "https://x.com/alisyaifudin18",
						},
						{
							label: "Email",
							href: "mailto:syaifudin.ali.muhammad@gmail.com",
						},
					],
				},
				{
					title: "Lainnya",
					items: [
						{
							label: "GitHub",
							href: "https://github.com/Alisyaifudin/kassir-desktop",
						},
						{
							label: "Blog",
							to: "/blog",
						},
					],
				},
			],
			copyright: `© ${new Date().getFullYear()} Muhammad Ali Syaifudin. Dibuat dengan <a href="https://docusaurus.io/">Docusaurus</a> ❤️.`,
		},
		prism: {
			theme: prismThemes.github,
			darkTheme: prismThemes.dracula,
		},
	} satisfies Preset.ThemeConfig,
};

export default config;
