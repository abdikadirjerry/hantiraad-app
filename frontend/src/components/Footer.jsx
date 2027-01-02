
import { Link } from "react-router-dom";
import { Phone, Mail, MapPin } from "lucide-react";
import { useLanguage } from "../context/useLanguage";

export default function Footer() {
  const { language } = useLanguage();

  const content = {
    so: {
      description:
        "Madal casri ah oo isku xirta dadka raadinaya guryo kiro ah, guryo iib ah, iyo dhulal la hubiyay iyo dilaaliinta lagu kalsoon yahay.",
      importantLinks: "Bogagga Muhiimka ah",
      properties: "Guryaha & Dhulalka",
      login: "Soo Gal Akoonkaaga",
      register: "Is-diiwaangeli (Macmiil / Dilaal)",
      contact: "Nala Soo Xiriir",
      copyright: "Xuquuqda oo dhan way dhowran tahay.",
    },
    en: {
      description:
        "A modern platform connecting people looking for rental homes, properties for sale, and verified land with trusted real estate agents.",
      importantLinks: "Important Links",
      properties: "Properties & Land",
      login: "Login to Your Account",
      register: "Register (Customer / Agent)",
      contact: "Contact Us",
      copyright: "All rights reserved.",
    },
  };

  const t = content[language] || content.so;

  return (
    <footer className="mt-16 border-t border-white/10 bg-brand-navy text-slate-300">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-12 sm:px-6 md:grid-cols-3 lg:px-8">
        <div>
          <Link
            to="/"
            className="mb-3 inline-flex"
          >
            <img
              src="/hantiraad-bg-navy-logo.svg"
              alt="HantiRaad"
              className="h-auto w-44 object-contain sm:w-48"
            />
          </Link>

          <p className="text-sm leading-relaxed text-slate-300/80">
            {t.description}
          </p>
        </div>

        <div>
          <h4 className="mb-3 font-bold text-white">
            {t.importantLinks}
          </h4>

          <ul className="space-y-2 text-sm">
            <li>
              <Link
                to="/"
                className="transition hover:text-brand-gold"
              >
                {t.properties}
              </Link>
            </li>

            <li>
              <Link
                to="/login"
                className="transition hover:text-brand-gold"
              >
                {t.login}
              </Link>
            </li>

            <li>
              <Link
                to="/register"
                className="transition hover:text-brand-gold"
              >
                {t.register}
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="mb-3 font-bold text-white">
            {t.contact}
          </h4>

          <ul className="space-y-2 text-sm text-slate-300/80">
            <li className="flex items-center gap-2">
              <MapPin className="h-4 w-4 shrink-0 text-brand-gold" />
              Hargeisa, Somaliland
            </li>

            <li className="flex items-center gap-2">
              <Phone className="h-4 w-4 shrink-0 text-brand-gold" />
              +252 63 4000000
            </li>

            <li className="flex items-center gap-2">
              <Mail className="h-4 w-4 shrink-0 text-brand-gold" />
              info@hantiraad.com
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10 py-4 text-center text-xs text-slate-400">
        © {new Date().getFullYear()} Hantiraad. {t.copyright}
      </div>
    </footer>
  );
}
