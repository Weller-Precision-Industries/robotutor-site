// Robotutor placeholder page: sends the interest form to the Worker named in config.js, and links the film to the form.
(() => {
	const endpoint = (window.ROBOTUTOR_INTEREST_ENDPOINT || '').trim();
	const form = document.getElementById('interest');
	const thanks = document.getElementById('thanks');
	const email = document.getElementById('email');
	const emailError = document.getElementById('email-error');
	const status = document.getElementById('form-status');
	const button = form.querySelector('button');
	const submitLabel = button.textContent;
	const interestLinks = document.querySelectorAll('a[href="#interest"]');
	// With scripts on, the inline error can point the visitor back to the email field.
	form.noValidate = true;
	form.tabIndex = -1;
	form.addEventListener('focus', () => email.focus({ preventScroll: true }));
	const FAILED = 'We couldn’t confirm your signup. Your email is still in the field. Try again or contact support below.';

	const showThanks = () => {
		form.hidden = true;
		thanks.hidden = false;
		for (const link of interestLinks) {
			link.href = '#thanks';
			link.textContent = link.classList.contains('skip') ? 'Skip to your confirmation' : 'View your confirmation';
		}
		thanks.focus();
	};

	// A browser without scripts posts the form straight to the Worker, which sends it back here with ?thanks=1.
	if (new URLSearchParams(location.search).get('thanks') === '1') showThanks();

	const emailOk = () => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim());
	const markEmail = (ok) => {
		emailError.hidden = ok;
		if (ok) {
			email.removeAttribute('aria-invalid');
			email.setAttribute('aria-describedby', 'eligibility');
		} else {
			email.setAttribute('aria-invalid', 'true');
			email.setAttribute('aria-describedby', 'eligibility email-error');
		}
	};
	email.addEventListener('input', () => {
		if (email.hasAttribute('aria-invalid') && emailOk()) markEmail(true);
	});

	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		if (button.disabled || form.hidden) return;
		status.textContent = '';
		if (!emailOk()) {
			markEmail(false);
			email.focus();
			return;
		}
		markEmail(true);
		const submittingFromButton = document.activeElement === button;
		button.disabled = true;
		email.readOnly = true;
		button.textContent = 'Sending…';
		const controller = new AbortController();
		const deadline = setTimeout(() => controller.abort(), 12000);
		try {
			if (!endpoint) throw new Error('Missing interest endpoint');
			const response = await fetch(endpoint, {
				signal: controller.signal,
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					email: email.value.trim(),
					website: form.elements.website.value,
				}),
			});
			const result = await response.json().catch(() => ({}));
			if (!response.ok || !result.ok) throw new Error(result.error || String(response.status));
			button.textContent = submitLabel;
			showThanks();
		} catch {
			status.textContent = FAILED;
			button.textContent = 'Try again';
		} finally {
			clearTimeout(deadline);
			button.disabled = false;
			email.readOnly = false;
			if (!form.hidden && submittingFromButton && document.activeElement === document.body) {
				button.focus({ preventScroll: true });
			}
		}
	});

	// The film links to the form: when it ends, a button over the last frame leads to the email field.
	const film = document.getElementById('film');
	const cta = document.getElementById('film-cta');
	if (film && cta) {
		film.addEventListener('ended', () => (cta.hidden = false));
		film.addEventListener('play', () => (cta.hidden = true));
	}
})();
