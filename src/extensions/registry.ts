"use client";
import type { WorldExtension } from "./types";
import { extension as game } from "./game";
import { extension as city } from "./city";
import { extension as showcase } from "./showcase";
import { extension as connect } from "./connect";
import { extension as space } from "./space";
import { extension as launches } from "./launches";
import { extension as discovery } from "./discovery";
import { extension as share } from "./share";
import { extension as community } from "./community";
import { extension as agents } from "./agents";

/** Every world plugin. The host (Lane C) renders all of their slots. Order = layer order. */
export const EXTENSIONS: WorldExtension[] = [city, space, showcase, connect, discovery, launches, community, agents, share, game];
