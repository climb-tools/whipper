#!/usr/bin/env bash
# Run on the host: lets the sandbox "whipper" reach the sites the literature
# research needs. Add a line to the list and run it again for more.
#
#     tools/allow-domains.sh
#
# To take one back:  sbx policy rm network --sandbox whipper --resource <domain>
set -euo pipefail

SANDBOX=whipper

DOMAINS=(
  # Leuthäusser's papers, preprints, DOIs and paper search
  www.sigmadewe.com
  arxiv.org
  export.arxiv.org
  doi.org
  dx.doi.org
  api.crossref.org
  api.openalex.org
  api.semanticscholar.org
  www.semanticscholar.org
  en.wikipedia.org
  de.wikipedia.org
  web.archive.org
  scholar.archive.org

  # Journals and open-access copies
  journals.sagepub.com
  link.springer.com
  www.sciencedirect.com
  www.mdpi.com
  www.tandfonline.com
  www.taylorfrancis.com
  onlinelibrary.wiley.com
  ieeexplore.ieee.org
  dl.acm.org
  asmedigitalcollection.asme.org
  iopscience.iop.org
  www.nature.com
  www.scielo.br
  hal.science
  core.ac.uk
  europepmc.org
  pmc.ncbi.nlm.nih.gov
  www.ncbi.nlm.nih.gov
  www.researchgate.net

  # University repositories and authors' pages
  re.public.polimi.it
  research-information.bris.ac.uk
  researchrepository.rmit.edu.au
  www.research-collection.ethz.ch
  www.epfl.ch
  people.bath.ac.uk
  staff.weber.edu
  ocw.mit.edu
  lida.sport-iat.de
  matthias-research.github.io
  mmacklin.com

  # Measurements: alpine clubs, makers, rope rescue, arboriculture, work safety
  www.petzl.com
  www.bergundsteigen.com
  assets.bergundsteigen.com
  www.alpenverein.de
  magazin.alpenverein.de
  theuiaa.org
  www.theuiaa.org
  www.caimateriali.org
  www.klatterforbundet.se
  publications.americanalpineclub.org
  itrsonline.org
  verticalsection.caves.org
  auf.isa-arbor.com
  www.bolt-products.com
  www.hownot2.com
  www.blackdiamondequipment.com
  www.hse.gov.uk
  publikationen.dguv.de

  # second round: hosts the searches could not reach, and Rust's own installer
  # (static.rust-lang.org, sh.rustup.rs) so the repo builds without a workaround
  archive.org
  api.archives-ouvertes.fr
  journaljerr.com
  theses.hal.science
  webthesis.biblio.polito.it
  iris.polito.it
  strathprints.strath.ac.uk
  dergipark.org.tr
  cyberleninka.org
  www.bigel-labs.de
  www.openaccessrepository.it
  www.alpenverein.at
  www.lamountaineers.org
  dc.ewu.edu
  www.planetmountain.com
  americanalpineclub.org
  research-repository.rmit.edu.au
  joa.isa-arbor.com
  www.itrsonline.org
  apps.dtic.mil
  eprints.whiterose.ac.uk
  dspace.zcu.cz
  yadda.icm.edu.pl
  pages.physics.ua.edu
  urn.kb.se
  umu.diva-portal.org
  duepublico2.uni-due.de
  ntrs.nasa.gov
  www.cs.usask.ca
  www.uni-trier.de
  orbi.uliege.be
  mujoco.readthedocs.io
  static.rust-lang.org
  sh.rustup.rs

  # third round: videos of real falls, to check what the model shows against
  # what happens (the video files come from changing hosts under googlevideo.com)
  www.youtube.com
  youtube.com
  m.youtube.com
  youtu.be
  youtubei.googleapis.com
  i.ytimg.com
  "*.googlevideo.com"
  vimeo.com
  player.vimeo.com
  "*.vimeocdn.com"
  # and papers the friction search still could not open
  idp.nature.com
  pdf.sciencedirectassets.com
)

sbx policy allow network --sandbox "$SANDBOX" "$(IFS=,; echo "${DOMAINS[*]}")"
