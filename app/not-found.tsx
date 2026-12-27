import Link from "next/link";
import { T } from "@/components/Lang";
import Waiting from "@/components/Waiting";

export default function NotFound() {
  return (
    <div className="head">
      <div className="finding">
        <h1 className="big">
          <T en="Out of bounds." zh="出界了。" />
        </h1>
        <p className="lead">
          <T en="There is no page here. Drop another and play on." zh="这里没有页面。补一球，继续打。" />
        </p>
        <div className="row">
          <Link className="btn" href="/" style={{ textDecoration: "none" }}>
            <T en="Back to Track·Y" zh="回到 Track·Y" />
          </Link>
        </div>
      </div>
      <div className="mirror lost" aria-hidden="true">
        <svg viewBox="-0.5 -1.1 1 1.16">
          <Waiting />
        </svg>
      </div>
    </div>
  );
}
