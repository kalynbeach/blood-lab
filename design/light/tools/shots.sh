out=$1; q=${2:-t=4}; cd "$(dirname "$0")/.."
j() { echo "$out/$1.png|index.html?$q&$2|$3|$4"; }
bun tools/shoot.ts "$(j lib-dark 'theme=dark#library' 1220 830)" "$(j lib-light 'theme=light#library' 1220 830)" "$(j com-dark 'theme=dark#compact' 480 800)" "$(j com-light 'theme=light#compact' 480 800)" "$(j stg-dark 'theme=dark&eq#stage' 1220 830)" "$(j stg-light 'theme=light#stage' 1220 830)" "$(j trace 'viz=trace#stage' 1220 830)" "$(j lib-eq 'theme=light&eq&queue#library' 1220 830)"
