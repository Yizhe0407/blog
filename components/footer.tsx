import { Year } from "@/components/year"
import { socialLinks } from "@/lib/social-links"

export function Footer() {
  return (
    <footer className="flex flex-col items-center pb-8 pt-12">
      <div className="flex items-center gap-6 py-6">
        {socialLinks.map(({ label, href, icon: Icon }) => (
          <a
            key={label}
            href={href}
            aria-label={label}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brown hover:text-red transition-colors"
          >
            <Icon size={24} />
          </a>
        ))}
      </div>

      <p className="text-subtle text-[15px] text-center">
        &copy; <Year /> Liao Yizhe &middot;{" "}
        <a
          href="https://yizhe.dev/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-red transition-colors"
        >
          Privacy
        </a>
      </p>
    </footer>
  )
}
