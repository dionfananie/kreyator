import { useState, type FormEvent } from "react";
import { redirect, useLoaderData, useSearchParams } from "react-router";

import { devEmailLogin, getViewer, googleConfigured } from "../../server/auth";
import {
	Spinner,
	btnGhost,
	btnPrimary,
	inputCls,
	labelCls,
} from "../features/settings/components/ui";
import { authClient } from "../shared/auth-client";
import type { Route } from "./+types/login";

export function meta(_args: Route.MetaArgs) {
	return [{ title: "Masuk | Kreyator" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
	const env = context.cloudflare.env;
	if (await getViewer(env, request)) throw redirect("/");
	return { google: googleConfigured(env), devEmail: devEmailLogin(env) };
}

function GoogleMark() {
	return (
		<svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
			<path
				fill="#EA4335"
				d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
			/>
		</svg>
	);
}

export default function Login() {
	const { google, devEmail } = useLoaderData<typeof loader>();
	const [params] = useSearchParams();
	const [busy, setBusy] = useState<"google" | "email" | null>(null);
	const [error, setError] = useState<string | null>(
		params.get("error") ? "Masuk dengan Google gagal. Coba lagi." : null,
	);

	const signInGoogle = async () => {
		setBusy("google");
		setError(null);
		const { error } = await authClient.signIn.social({
			provider: "google",
			callbackURL: "/",
			errorCallbackURL: "/login?error=google",
		});
		if (error) {
			setBusy(null);
			setError(error.message ?? "Masuk dengan Google gagal. Coba lagi.");
		}
	};

	const signInEmail = async (e: FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		const f = new FormData(e.currentTarget);
		const email = String(f.get("email") ?? "");
		const password = String(f.get("password") ?? "");
		setBusy("email");
		setError(null);
		const signIn = await authClient.signIn.email({ email, password });
		let error = signIn.error;
		if (error?.status === 401) {
			const signUp = await authClient.signUp.email({
				email,
				password,
				name: email.split("@")[0] ?? "Dev",
			});
			error = signUp.error;
		}
		if (error) {
			setBusy(null);
			setError(error.message ?? "Gagal masuk.");
			return;
		}
		window.location.assign("/");
	};

	return (
		<main className="grid min-h-dvh place-items-center bg-canvas p-4">
			<div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-7">
				<h1 className="font-display text-2xl font-bold tracking-tight">
					Masuk ke Kreyator
				</h1>
				<p className="mt-1 text-sm text-ink-muted">
					Dari ide sampai video siap tayang.
				</p>

				{error && (
					<p
						role="alert"
						className="mt-5 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger-ink"
					>
						{error}
					</p>
				)}

				<button
					type="button"
					disabled={!google || busy !== null}
					onClick={() => void signInGoogle()}
					className={`${btnPrimary} mt-6 w-full`}
				>
					{busy === "google" ? <Spinner /> : <GoogleMark />}
					Masuk dengan Google
				</button>
				{!google && (
					<p className="mt-2 text-xs text-amber-300">
						Login Google belum dikonfigurasi di server (GOOGLE_CLIENT_ID dan
						GOOGLE_CLIENT_SECRET).
					</p>
				)}

				{devEmail && (
					<form onSubmit={(e) => void signInEmail(e)} className="mt-6 border-t border-line pt-5">
						<p className="mb-3 text-xs text-ink-muted">
							Khusus development: masuk atau buat akun uji dengan email.
						</p>
						<label htmlFor="email" className={labelCls}>
							Email
						</label>
						<input id="email" name="email" type="email" required className={inputCls} />
						<label htmlFor="password" className={`${labelCls} mt-3`}>
							Password (min. 8 karakter)
						</label>
						<input
							id="password"
							name="password"
							type="password"
							minLength={8}
							required
							className={inputCls}
						/>
						<button
							type="submit"
							disabled={busy !== null}
							className={`${btnGhost} mt-4 w-full`}
						>
							{busy === "email" && <Spinner />}
							Masuk (dev)
						</button>
					</form>
				)}
			</div>
		</main>
	);
}
