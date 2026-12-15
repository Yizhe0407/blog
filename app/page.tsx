import type { Metadata } from "next"
import { BikeHero } from "@/components/bike-hero"
import { NoteCard } from "@/components/note-card"
import { homeSpots } from "@/lib/home-spots"
import { getAllPosts } from "@/lib/posts"

export const metadata: Metadata = { alternates: { canonical: "/" } }

export default function HomePage() {
  const posts = getAllPosts()
  const spots = homeSpots()

  return (
    <>
      <BikeHero
        scrollHeight="320vh"
        className="-mt-[84px] sm:-mt-[122px]"
        spots={spots}
      >
        {/* top-right tagline */}
        <div className="absolute top-[128px] sm:top-[140px] right-8 sm:right-24 portrait:relative portrait:inset-auto portrait:row-start-1 portrait:justify-self-end portrait:mt-[128px] portrait:mr-8 sm:portrait:mr-24 max-w-[180px] sm:max-w-[240px] flex flex-col gap-2 text-right pointer-events-none">
          <h1
            className="text-[18px] sm:text-[24px] font-extrabold leading-tight text-foreground"
            style={{ fontFamily: "var(--font-comic-relief)" }}
          >
            Ideas, assembled.
          </h1>
          <p
            className="text-[12px] sm:text-[14px] font-normal leading-relaxed text-subtle"
            style={{ fontFamily: "var(--font-comic-relief)" }}
          >
            A blog where scattered thoughts come together — just like a bike.
          </p>
        </div>

        {/* bottom-left tagline */}
        <div className="absolute bottom-12 sm:bottom-16 left-8 sm:left-24 portrait:relative portrait:inset-auto portrait:row-start-3 portrait:justify-self-start portrait:mb-12 sm:portrait:mb-16 portrait:ml-8 sm:portrait:ml-24 max-w-[160px] sm:max-w-[220px] flex flex-col gap-1 pointer-events-none">
          <p
            className="text-[18px] sm:text-[22px] font-extrabold leading-tight text-foreground"
            style={{ fontFamily: "var(--font-comic-relief)" }}
          >
            Ride.
            <br />
            Read.
            <br />
            Reflect.
          </p>
          <p
            className="text-[12px] sm:text-[13px] font-normal leading-relaxed text-subtle"
            style={{ fontFamily: "var(--font-comic-relief)" }}
          >
            Notes from someone who thinks on two wheels.
          </p>
        </div>

        {/* scroll hint */}
        <div className="absolute bottom-8 right-1/2 translate-x-1/2 pointer-events-none">
          <svg
            className="motion-safe:animate-bounce text-subtle"
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M10 3v14M4 11l6 6 6-6"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </BikeHero>

      <section className="select-none mx-auto max-w-[1440px] px-5 sm:px-8 md:px-12 lg:px-[72px] pb-16">
        <div className="mb-6 flex items-center gap-1.5">
          <span
            className="inline-block px-2 py-0.5 text-base capitalize leading-[1.4] rounded-tag border-[1.5px] border-ink bg-tan font-bold text-ink"
          >
            Latest
          </span>
          <span
            className="text-base font-semibold capitalize text-foreground leading-[1.4]"
          >
            Posted
          </span>
        </div>

        <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((post) => (
            <NoteCard key={post.slug} post={post} />
          ))}
        </div>
      </section>
    </>
  )
}
