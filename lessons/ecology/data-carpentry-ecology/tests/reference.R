# Independent numerical oracle; requires only base R, not ggplot2 or BioLang.
# Run from this tests directory: Rscript reference.R
# Output files are test oracles only. The notebook never reads them.
data <- read.csv('../surveys_complete_77_89.csv', na.strings=c('', 'NA'))
stopifnot(nrow(data)==16878, ncol(data)==13)
types <- sort(unique(data$plot_type))
box_rows <- list()
for (panel in c('all','F','M','NA')) {
  part <- if (panel=='all') data else if (panel=='NA') data[is.na(data$sex),] else data[!is.na(data$sex) & data$sex==panel,]
  for (group in types) {
    x <- na.omit(part$hindfoot_length[part$plot_type==group])
    q <- unname(quantile(x,c(.25,.5,.75),type=7))
    inner <- x[x>=q[1]-1.5*(q[3]-q[1]) & x<=q[3]+1.5*(q[3]-q[1])]
    box_rows[[length(box_rows)+1]] <- data.frame(panel=panel,group=group,n=length(x),q1=q[1],median=q[2],q3=q[3],low=min(inner),high=max(inner))
  }
}
write.csv(do.call(rbind,box_rows),'reference-boxplots.csv',row.names=FALSE)
density_rows <- lapply(types, function(group) {
  x <- na.omit(data$hindfoot_length[data$plot_type==group])
  d <- density(x, bw='nrd0', kernel='gaussian', n=512, from=min(x), to=max(x))
  data.frame(group=group,index=0:511,x=d$x,density=d$y,bandwidth=d$bw)
})
write.csv(do.call(rbind,density_rows),'reference-violin.csv',row.names=FALSE)
cat('R oracle: 20 boxplots, 2560 density positions; complete pairs:',sum(complete.cases(data[c('weight','hindfoot_length')])), '\n')
