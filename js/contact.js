// Contact page: writes the visitor's message and opens it in WhatsApp or email. Nothing goes through a server.
(() => {
  const PHONE = '15068995120';
  const EMAIL = 'samira.goodarziii@gmail.com';
  // Windows silently refuses to open email links longer than about 2000 characters
  const EMAIL_LINK_MAX = 2000;

  const form = document.querySelector('#message-form');
  const { name, day, text } = form.elements;
  const dayField = document.querySelector('#day-field');
  const preview = form.querySelector('.preview');
  const note = form.querySelector('.form-note');
  const copy = form.querySelector('.copy');
  // Shows the line under the buttons, clear of the bar at the bottom of phones
  const say = words => {
    note.textContent = words;
    copy.hidden = false;
    copy.textContent = 'Copy the message';
    form.querySelector('.outbox').scrollIntoView({ block: 'nearest' });
  };

  const topics = {
    book: { subject: 'Appointment request', line: 'I would like to book an appointment.', day: true },
    question: { subject: 'Question about a service', line: 'I have a question about a service.' },
    private: { subject: 'Private room request', line: 'I would like to book the private room.', day: true },
    feedback: { subject: 'Feedback', line: 'I have some feedback for you.' },
    other: { subject: 'Message', line: '' },
  };
  const topic = () => topics[form.elements.topic.value];

  const pad = number => String(number).padStart(2, '0');
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Moncton' }));
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const chosenDay = () => new Date(`${day.value}T00:00`);

  // Half an emoji, left when a paste is cut at the length limit, would break the link
  const clean = value => value.replace(/\p{Cs}/gu, '').trim();
  const compose = (who = clean(name.value), words = clean(text.value)) => {
    const about = [`Hello Samira, my name is ${who}.`, topic().line];
    if (topic().day && day.value) {
      about.push(`Preferred day: ${chosenDay().toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}.`);
    }
    return `${about.filter(Boolean).join('\n')}\n\n${words}`;
  };
  // In a browser, wa.me turns emoji into question marks. The address it leads to keeps them.
  const whatsappLink = () => {
    const words = compose();
    const start = /[\u{10000}-\u{10FFFF}]/u.test(words) ? `https://api.whatsapp.com/send?phone=${PHONE}&text=` : `https://wa.me/${PHONE}?text=`;
    return start + encodeURIComponent(words);
  };
  const emailLink = () => {
    const subject = encodeURIComponent(`${topic().subject} from ${clean(name.value)}`);
    return `mailto:${EMAIL}?subject=${subject}&body=${encodeURIComponent(compose().replace(/\n/g, '\r\n'))}`;
  };

  const paint = () => {
    dayField.hidden = !topic().day;
    preview.textContent = compose(clean(name.value) || '…', clean(text.value) || '…').replace('….', '…');
  };

  const problems = {
    name: () => clean(name.value) ? '' : 'Please tell us your name.',
    day: () => {
      if (!topic().day) return '';
      if (day.validity.badInput) return 'This date is not complete. Finish it or clear it.';
      if (!day.value) return '';
      if (day.value < today) return 'This day has passed. Please pick a later one.';
      return chosenDay().getDay() === 0 ? 'We are closed on Sunday. Please pick another day.' : '';
    },
    text: () => clean(text.value) ? '' : 'Please write a few words so we can help.',
  };
  const check = field => {
    const problem = problems[field.name]();
    document.querySelector(`#${field.id}-error`).textContent = problem;
    field.setAttribute('aria-invalid', Boolean(problem));
    return !problem;
  };

  form.noValidate = true;
  day.min = today;
  form.querySelector('.outbox-title').hidden = preview.hidden = false;
  form.addEventListener('input', event => {
    paint();
    note.textContent = '';
    copy.hidden = true;
    // A message about a mistake goes away as soon as the mistake is fixed
    if (event.target.getAttribute('aria-invalid') === 'true') check(event.target);
  });
  day.addEventListener('change', () => check(day));

  form.addEventListener('submit', event => {
    event.preventDefault();
    const wrong = [name, day, text].filter(field => !check(field));
    if (wrong.length) { note.textContent = ''; copy.hidden = true; wrong[0].focus(); return; }
    const byEmail = event.submitter?.value === 'email';
    const link = byEmail ? emailLink() : whatsappLink();
    if (byEmail && link.length > EMAIL_LINK_MAX) {
      say(`This message is too long for the email button. Copy it and send it to ${EMAIL}, or use WhatsApp.`);
      return;
    }
    say(byEmail
      ? `Your email should be opening. Press send there. If nothing opens, copy the message and send it to ${EMAIL}.`
      : 'WhatsApp should be opening. Press send there.');
    location.href = link;
  });

  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(compose());
      copy.textContent = 'Copied';
    } catch {
      getSelection().selectAllChildren(preview);
      copy.textContent = 'Selected, ready to copy';
    }
  });

  // Also runs when the visitor comes back from WhatsApp and the browser refills the form
  addEventListener('pageshow', paint);
})();
