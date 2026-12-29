import type { ReactNode } from "react";
import clsx from "clsx";
import Heading from "@theme/Heading";
import styles from "./styles.module.css";

type FeatureItem = {
	title: string;
	description: ReactNode;
};

const FeatureList: FeatureItem[] = [
	{
		title: "Offline-first",
		description: (
			<>
				Semua data tersimpan di SQLite lokal. Aplikasi tetap bekerja tanpa internet, lalu
				menyinkronkan ke server saat diminta.
			</>
		),
	},
	{
		title: "Satu layar, dua peran",
		description: (
			<>
				Admin mengelola katalog, laporan, uang, dan pengaturan; kasir fokus menjual dan
				mencatat pembelian.
			</>
		),
	},
	{
		title: "Dibangun dengan Effect",
		description: (
			<>
				Layanan data tunggal memakai Effect-TS: error bertipe, stream reaktif, dan
				transaksi SQLite yang konsisten.
			</>
		),
	},
];

function Feature({ title, description }: FeatureItem) {
	return (
		<div className={clsx("col col--4")}>
			<div className="text--center padding-horiz--md">
				<Heading as="h3">{title}</Heading>
				<p>{description}</p>
			</div>
		</div>
	);
}

export default function HomepageFeatures(): ReactNode {
	return (
		<section className={styles.features}>
			<div className="container">
				<div className="row">
					{FeatureList.map((props, idx) => (
						<Feature key={idx} {...props} />
					))}
				</div>
			</div>
		</section>
	);
}
