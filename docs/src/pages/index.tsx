import type { ReactNode } from "react";
import clsx from "clsx";
import Link from "@docusaurus/Link";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import Layout from "@theme/Layout";
import Heading from "@theme/Heading";

import HomeImg from "@site/static/img/screens/home.png";
import PosImg from "@site/static/img/screens/pos.png";
import ReportImg from "@site/static/img/screens/report-viewer.png";
import AnalyticsImg from "@site/static/img/screens/analytics-cashflow.png";

import styles from "./index.module.css";

function HomepageHeader() {
	const { siteConfig } = useDocusaurusContext();
	return (
		<header className={clsx("hero hero--primary", styles.heroBanner)}>
			<div className="container">
				<Heading as="h1" className="hero__title">
					{siteConfig.title}
				</Heading>
				<p className="hero__subtitle">{siteConfig.tagline}</p>
				<div className={styles.buttons}>
					<Link className="button button--secondary button--lg" to="/docs/intro">
						Mulai Membaca
					</Link>
					<Link
						className="button button--outline button--lg"
						href="https://github.com/Alisyaifudin/kassir-desktop"
					>
						GitHub
					</Link>
				</div>
			</div>
		</header>
	);
}

const FEATURES = [
	{
		title: "Toko & Stok",
		desc: "Penjualan dan pembelian dengan keranjang multi-tab, diskon per baris, biaya tambahan, pembayaran split, kredit, dan struk thermal.",
		icon: "🛒",
	},
	{
		title: "Produk & Kombo",
		desc: "Katalog dengan multi-listing, lot stok bermodal, riwayat pergerakan, gambar, kategori, biaya lainnya, dan paket kombo.",
		icon: "📦",
	},
	{
		title: "Riwayat & Utang",
		desc: "Ledger transaksi lengkap, koreksi bercatatan, pencarian komprehensif, reproduksi resi, dan pelacakan utang pelanggan.",
		icon: "🧾",
	},
	{
		title: "Laporan Keuangan",
		desc: "Klasifikasi baris transaksi, laporan periode Hari–Tahun, kategori laporan, unduh PDF/JSON, dan deteksi perubahan.",
		icon: "📊",
	},
	{
		title: "Analisis",
		desc: "Arus kas, laba, produk, waktu sibuk, komposisi pembayaran, dan jaringan produk yang sering dibeli bersama.",
		icon: "📈",
	},
	{
		title: "Sinkronisasi v2",
		desc: "Sepuluh grup data independen, manual atau langsung via WebSocket, token di OS keyring, dan sinkronisasi satu produk.",
		icon: "🔄",
	},
];

function Feature({ title, desc, icon }: (typeof FEATURES)[number]) {
	return (
		<div className={clsx("col col--4", styles.featureCard)}>
			<div className={styles.featureIcon} aria-hidden="true">
				{icon}
			</div>
			<Heading as="h3">{title}</Heading>
			<p>{desc}</p>
		</div>
	);
}

function ScreenshotShowcase() {
	return (
		<section className={styles.showcase}>
			<div className="container">
				<Heading as="h2">Tampilan Aplikasi</Heading>
				<p className={styles.showcaseLead}>
					Layout desktop dan phone, mode terang dan gelap. Lihat katalog screenshot lengkap di
					repository.
				</p>
				<div className={styles.shotGrid}>
					<figure className={styles.shotWide}>
						<img src={HomeImg} alt="Beranda Kassir" />
						<figcaption>Beranda — ringkasan hari ini dan menu</figcaption>
					</figure>
					<figure>
						<img src={PosImg} alt="Halaman Toko" />
						<figcaption>Toko — keranjang penjualan</figcaption>
					</figure>
					<figure>
						<img src={ReportImg} alt="Viewer laporan keuangan" />
						<figcaption>Laporan — viewer periode</figcaption>
					</figure>
					<figure className={styles.shotWide}>
						<img src={AnalyticsImg} alt="Analisis arus kas" />
						<figcaption>Analisis — arus kas</figcaption>
					</figure>
				</div>
			</div>
		</section>
	);
}

export default function Home(): ReactNode {
	return (
		<Layout
			title="Dokumentasi Kassir"
			description="Dokumentasi aplikasi kasir desktop Kassir: penjualan, stok, laporan keuangan, analisis, dan sinkronisasi."
		>
			<HomepageHeader />
			<main>
				<section className={styles.features}>
					<div className="container">
						<div className="row">
							{FEATURES.map((feature) => (
								<Feature key={feature.title} {...feature} />
							))}
						</div>
					</div>
				</section>
				<ScreenshotShowcase />
				<section className={styles.cta}>
					<div className="container">
						<Heading as="h2">Siap mulai?</Heading>
						<p>
							Pasang aplikasi di Windows, atau pelajari arsitektur dan cara menjalankan proyek
							dari sumber.
						</p>
						<div className={styles.buttons}>
							<Link className="button button--primary button--lg" to="/docs/install">
								Instalasi
							</Link>
							<Link className="button button--secondary button--lg" to="/docs/intro">
								Baca Dokumentasi
							</Link>
						</div>
					</div>
				</section>
			</main>
		</Layout>
	);
}
