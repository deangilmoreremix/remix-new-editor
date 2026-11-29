sheet () 
{ 
    out=$1;
    shift;
    ffmpeg -v error -y $(for f in "$@";
do
    echo -i $f;
done) -filter_complex "$(for i in 0 1 2 3;
do
    echo -n "[$i]scale=960:540[s$i];";
done)[s0][s1]hstack[a];[s2][s3]hstack[b];[a][b]vstack" -frames:v 1 $out
}
