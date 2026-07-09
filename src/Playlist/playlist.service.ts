import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthService } from 'src/Auth/auth.service';
import { SpotifyAPIService } from 'src/SpotifyAPI/spotifyApi.service';
import { GoogleSheetsService } from 'src/GoogleSheets/googleSheets.service';
import { StatsService } from 'src/Stats/stats.service';

export interface ArtistTrackCount {
  [artistId: string]: { points: number; name: string };
}

@Injectable()
export class PlaylistService {
  @Inject(ConfigService)
  public config: ConfigService;
  constructor(
    private readonly authService: AuthService,
    private readonly spotifyApiService: SpotifyAPIService,
    private readonly googleSheetService: GoogleSheetsService,
    private readonly statsService: StatsService,
  ) {}

  async getUserPlaylists() {
    this.spotifyApiService.initClient();
    const userId = this.authService.config.get('SPOTIFY_USER_ID');
    try {
      const res = await this.spotifyApiService.spotifyApi.getUserPlaylists(
        userId,
      );
      return res.body;
    } catch (error) {
      await this.authService.refreshTokens();
      const res = await this.spotifyApiService.spotifyApi.getUserPlaylists(
        userId,
      );
      return res.body;
    }
  }

  async getPlaylist() {
    this.spotifyApiService.initClient();
    try {
      const res = await this.spotifyApiService.spotifyApi.getPlaylist(
        this.config.get('MAIN_PLAYLIST_ID'),
      );
      return res.body;
    } catch (error) {
      await this.authService.refreshTokens();
      const res = await this.spotifyApiService.spotifyApi.getPlaylist(
        this.config.get('MAIN_PLAYLIST_ID'),
      );
      return res.body;
    }
  }

  async getPlaylistTracks(playlistId: string) {
    try {
      const res = await this.getTracks(playlistId);
      return res;
    } catch (error) {
      await this.authService.refreshTokens();

      const res = await this.getTracks(playlistId);
      return res;
    }
  }

  async getTracks(playlistId: string) {
    const data = await this.spotifyApiService.spotifyApi.getPlaylistTracks(
      playlistId,
    );
    const numBatches = Math.ceil(data.body.total / 100);
    const promises = [];
    for (let batchNum = 1; batchNum < numBatches; batchNum++) {
      const promise = this.spotifyApiService.spotifyApi.getPlaylistTracks(
        playlistId,
        {
          offset: batchNum * 100,
        },
      );
      promises.push(promise);
    }
    const rawSongData = await Promise.all(promises);
    let songs: SpotifyApi.PlaylistTrackObject[] = data.body.items;
    for (let i = 0; i < rawSongData.length; i++) {
      songs = songs.concat(rawSongData[i].body.items);
    }
    // items can have a null track (removed/unavailable on Spotify)
    return songs.filter((song) => song?.track?.id);
  }

  filterOutTracks(
    tracks: SpotifyApi.PlaylistTrackObject[],
    tracksToExclude: SpotifyApi.PlaylistTrackObject[],
  ) {
    const tempTracksIds = tracksToExclude.map((track) => track.track.id);
    return tracks.filter((track) => !tempTracksIds.includes(track.track.id));
  }

  dedupeTracks(tracks: SpotifyApi.PlaylistTrackObject[]) {
    const seenUris = new Set<string>();
    return tracks.filter((track) => {
      if (seenUris.has(track.track.uri)) {
        return false;
      }
      seenUris.add(track.track.uri);
      return true;
    });
  }

  async organizePlaylist(
    promotionOneTracks: SpotifyApi.PlaylistTrackObject[],
    promotionTwoTracks: SpotifyApi.PlaylistTrackObject[],
    compilationTracks: SpotifyApi.PlaylistTrackObject[],
    favoritesTracks: SpotifyApi.PlaylistTrackObject[],
    releasesTracks: SpotifyApi.PlaylistTrackObject[],
    temporaryTracks: SpotifyApi.PlaylistTrackObject[],
    numOfRetrys = 0,
  ) {
    // a playlist can contain the same track twice on Spotify
    promotionOneTracks = this.dedupeTracks(promotionOneTracks);
    promotionTwoTracks = this.dedupeTracks(promotionTwoTracks);
    compilationTracks = this.dedupeTracks(compilationTracks);
    favoritesTracks = this.dedupeTracks(favoritesTracks);
    releasesTracks = this.dedupeTracks(releasesTracks);
    temporaryTracks = this.dedupeTracks(temporaryTracks);
    // cross-playlist ownership: Promotion 1 > Promotion 2 > compilation,
    // favorites > releases
    promotionTwoTracks = this.filterOutTracks(
      promotionTwoTracks,
      promotionOneTracks,
    );
    compilationTracks = this.filterOutTracks(compilationTracks, [
      ...promotionOneTracks,
      ...promotionTwoTracks,
    ]);
    releasesTracks = this.filterOutTracks(releasesTracks, favoritesTracks);
    promotionOneTracks = this.filterOutTracks(
      promotionOneTracks,
      temporaryTracks,
    );
    promotionTwoTracks = this.filterOutTracks(
      promotionTwoTracks,
      temporaryTracks,
    );
    compilationTracks = this.filterOutTracks(
      compilationTracks,
      temporaryTracks,
    );
    favoritesTracks = this.filterOutTracks(favoritesTracks, temporaryTracks);
    releasesTracks = this.filterOutTracks(releasesTracks, temporaryTracks);
    const shuffledCompTracks = this.shuffleTracks(compilationTracks);
    const shuffledFavoritesTracks = this.shuffleTracks(favoritesTracks);
    const shuffledReleasesTracks = this.getNRandomTracksPerAlbum(
      releasesTracks,
      1,
    ).sort(
      (a, b) =>
        new Date(b.track.album.release_date).getTime() -
        new Date(a.track.album.release_date).getTime(),
    );
    const [catOneP1Tracks, catOneP2Tracks, catOneCompTracks] =
      this.getCategoryOneTracks(
        promotionOneTracks,
        promotionTwoTracks,
        compilationTracks,
      );
    const [catTwoP1Tracks, catTwoP2Tracks, catTwoCompTracks] =
      this.getCategoryTwoTracks(
        promotionOneTracks,
        promotionTwoTracks,
        // a compilation track already picked for category 1 must not
        // reappear in the category 2 slice
        this.filterOutTracks(shuffledCompTracks, catOneCompTracks),
      );
    const catOneTracks = [
      ...catOneP1Tracks,
      ...catOneP2Tracks,
      ...catOneCompTracks,
    ];
    const catTwoTracks = [
      ...catTwoP1Tracks,
      ...catTwoP2Tracks,
      ...catTwoCompTracks,
    ];

    const favoriteTracksWithoutCatOne = this.filterOutTracks(
      shuffledFavoritesTracks,
      catOneTracks,
    );
    const favoriteTracksWithoutCatOneAndTwo = this.filterOutTracks(
      favoriteTracksWithoutCatOne,
      catTwoTracks,
    );
    const releaseTracksWithoutCatOne = this.filterOutTracks(
      shuffledReleasesTracks,
      catOneTracks,
    );
    const releaseTracksWithoutCatOneAndTwo = this.filterOutTracks(
      releaseTracksWithoutCatOne,
      catTwoTracks,
    );

    const numOfFavTracksToAddToCatOne =
      170 -
      (catOneP1Tracks.length +
        catOneP2Tracks.length +
        catOneCompTracks.length +
        temporaryTracks.length);

    const {
      favTracksToAddToCatOne,
      favTracksToAddToCatTwo,
      releasesTrackToAddToCatTwo,
      artistsTrackCount,
    } = await this.addTracksFromFavoritesAndReleases({
      catOneCompTracks,
      catTwoP1Tracks,
      catTwoP2Tracks,
      catTwoCompTracks,
      favoritesTracks: favoriteTracksWithoutCatOneAndTwo,
      releasesTracks: releaseTracksWithoutCatOneAndTwo,
      numOfFavTracksToAddToCatOne,
    });

    const updatedCatOneTracks = this.shuffleTracks([
      ...catOneP1Tracks,
      ...catOneP2Tracks,
      ...catOneCompTracks,
      ...temporaryTracks,
      ...favTracksToAddToCatOne,
    ]);
    const updatedCatTwoTracks = this.shuffleTracks([
      ...catTwoP1Tracks,
      ...catTwoP2Tracks,
      ...catTwoCompTracks,
      ...favTracksToAddToCatTwo,
      ...releasesTrackToAddToCatTwo,
    ]);

    const catOneTracksUris = updatedCatOneTracks.map(
      (track) => track.track.uri,
    );
    const catTwoTracksUris = updatedCatTwoTracks.map(
      (track) => track.track.uri,
    );
    const tracksUris = [...catOneTracksUris, ...catTwoTracksUris];
    const hasDuplicate = new Set(tracksUris).size !== tracksUris.length;

    if (hasDuplicate || tracksUris.length < 500) {
      if (hasDuplicate) {
        const allTracks = [...updatedCatOneTracks, ...updatedCatTwoTracks];
        const seenUris = new Set<string>();
        const duplicateUris = [
          ...new Set(
            tracksUris.filter((uri) => {
              if (seenUris.has(uri)) {
                return true;
              }
              seenUris.add(uri);
              return false;
            }),
          ),
        ];
        const duplicateNames = duplicateUris.map(
          (uri) =>
            allTracks.find((track) => track.track.uri === uri)?.track.name,
        );
        console.log('Duplicates found:', duplicateUris, duplicateNames);
      } else {
        console.log(`Not enough tracks: ${tracksUris.length} < 500`);
      }
      // reshuffling can change which tracks pass the artist point cap,
      // but never publish under 500 tracks: give up after a few attempts
      // and leave the current main playlist untouched
      if (numOfRetrys >= 5) {
        throw new HttpException(
          `Could not build a valid playlist after ${numOfRetrys} attempts (${
            hasDuplicate ? 'duplicates' : 'under 500 tracks'
          }), keeping current playlist`,
          HttpStatus.INTERNAL_SERVER_ERROR,
        );
      }
      await this.organizePlaylist(
        promotionOneTracks,
        promotionTwoTracks,
        compilationTracks,
        favoritesTracks,
        releasesTracks,
        temporaryTracks,
        numOfRetrys + 1,
      );
    } else {
      try {
        // await this.googleSheetService.createSheet({
        //   catOneP1Tracks,
        //   catOneP2Tracks,
        //   catOneCompTracks,
        //   catOneFavTracks: favTracksToAddToCatOne,
        //   catOneTempTracks: temporaryTracks,
        //   catTwoP1Tracks,
        //   catTwoP2Tracks,
        //   catTwoCompTracks,
        //   catTwoFavTracks: favTracksToAddToCatTwo,
        //   catTwoReleasesTracks: releasesTrackToAddToCatTwo,
        // });
        // const orderedArtistsTrackCount =
        //   this.statsService.orderArtistsByNumberOfTracks(artistsTrackCount);
        // await this.googleSheetService.createTracksCountSheet(
        //   orderedArtistsTrackCount,
        // );

        await this.updateMainPlaylist(tracksUris);
        console.log('End of the process');
      } catch (error) {
        throw new HttpException(
          error.message,
          HttpStatus.INTERNAL_SERVER_ERROR,
        );
      }
    }
  }

  getCategoryOneTracks(
    promotionOneTracks: SpotifyApi.PlaylistTrackObject[],
    promotionTwoTracks: SpotifyApi.PlaylistTrackObject[],
    compilationTracks: SpotifyApi.PlaylistTrackObject[],
  ) {
    const categoryOneTracksFromPlaylistOne =
      this.filterTracksPerDaysSinceReleaseDate(
        promotionOneTracks,
        this.config.get('DAYS_IN_FIRST_CATEGORY_FOR_PROMOTION_ONE'),
        'before',
      );
    const categoryOneTracksFromPlaylistTwo =
      this.getCategoryOneTracksFromPlaylistTwo(promotionTwoTracks);
    const categoryOneTrackFromCompilationPlaylist =
      this.filterTracksPerDaysSinceReleaseDate(
        compilationTracks,
        this.config.get('DAYS_IN_FIRST_CATEGORY_FOR_COMPILATION'),
        'before',
      );

    return [
      categoryOneTracksFromPlaylistOne,
      categoryOneTracksFromPlaylistTwo,
      categoryOneTrackFromCompilationPlaylist,
    ];
  }

  getCategoryTwoTracks(
    promotionOneTracks: SpotifyApi.PlaylistTrackObject[],
    promotionTwoTracks: SpotifyApi.PlaylistTrackObject[],
    compilationTracks: SpotifyApi.PlaylistTrackObject[],
  ) {
    const categoryTwoTracksFromPlaylistOne =
      this.filterTracksPerDaysSinceReleaseDate(
        promotionOneTracks,
        this.config.get('DAYS_IN_FIRST_CATEGORY_FOR_PROMOTION_ONE'),
        'after',
      );
    const selectedCategoryTwoTracksFromPlaylistOne =
      this.getNRandomTracksPerAlbum(categoryTwoTracksFromPlaylistOne, 1);

    const categoryTwoTracksFromPlaylistTwo =
      this.filterTracksPerDaysSinceReleaseDate(
        promotionTwoTracks,
        this.config.get('DAYS_IN_FIRST_CATEGORY_FOR_PROMOTION_TWO'),
        'after',
      );
    const selectedCategoryTwoTracksFromPlaylistTwo =
      this.getNRandomTracksPerAlbum(categoryTwoTracksFromPlaylistTwo, 1);

    const categoryTwoTracksFromCompilationPlaylist = compilationTracks.slice(
      0,
      50,
    );

    return [
      selectedCategoryTwoTracksFromPlaylistOne,
      selectedCategoryTwoTracksFromPlaylistTwo,
      categoryTwoTracksFromCompilationPlaylist,
    ];
  }

  async updateMainPlaylist(tracksUris: string[]) {
    // intentional business rule: the main playlist is capped at 500 tracks
    const MAX_PLAYLIST_SIZE = 500;
    if (tracksUris.length > MAX_PLAYLIST_SIZE) {
      console.log(
        `Playlist capped at ${MAX_PLAYLIST_SIZE} tracks: dropping ${
          tracksUris.length - MAX_PLAYLIST_SIZE
        } tracks`,
      );
      tracksUris = tracksUris.slice(0, MAX_PLAYLIST_SIZE);
    }
    const mainPlaylistId = this.config.get('MAIN_PLAYLIST_ID');
    // snapshot the current playlist so a failed update can be rolled back
    // instead of leaving the playlist empty or partial
    const previousTracks = await this.getPlaylistTracks(mainPlaylistId);
    const previousUris = previousTracks.map((track) => track.track.uri);
    try {
      await this.setPlaylistTracks(mainPlaylistId, tracksUris);
      console.log('Playlist updated!');
    } catch (error) {
      console.log(
        `Playlist update failed (${error.message}), restoring previous playlist`,
      );
      try {
        await this.setPlaylistTracks(mainPlaylistId, previousUris);
        console.log('Previous playlist restored');
      } catch (restoreError) {
        console.error(
          `Restore failed too: ${restoreError.message} - playlist may be partial`,
        );
      }
      throw new HttpException(error.message, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  async setPlaylistTracks(playlistId: string, tracksUris: string[]) {
    // replace swaps the first 100 tracks atomically (clear + set in one
    // call), the rest is appended in 100-track batches (Spotify API limit)
    await this.spotifyApiService.spotifyApi.replaceTracksInPlaylist(
      playlistId,
      tracksUris.slice(0, 100),
    );
    for (let offset = 100; offset < tracksUris.length; offset += 100) {
      await this.spotifyApiService.spotifyApi.addTracksToPlaylist(
        playlistId,
        tracksUris.slice(offset, offset + 100),
      );
    }
  }

  getCategoryOneTracksFromPlaylistTwo(
    tracks: SpotifyApi.PlaylistTrackObject[],
  ) {
    const filteredTracksByDate = this.filterTracksPerDaysSinceReleaseDate(
      tracks,
      this.config.get('DAYS_IN_FIRST_CATEGORY_FOR_PROMOTION_TWO'),
      'before',
    );

    const selectedTracks = this.getNRandomTracksPerAlbum(
      filteredTracksByDate,
      6,
    );
    return selectedTracks;
  }

  getNRandomTracksPerAlbum(
    tracks: SpotifyApi.PlaylistTrackObject[],
    numberOfTracks: number,
  ) {
    const playlistAlbums: {
      [albumId: string]: SpotifyApi.PlaylistTrackObject[];
    } = {};

    tracks.forEach((track) => {
      const { album } = track.track;
      if (playlistAlbums[album.id]) {
        playlistAlbums[album.id].push(track);
      } else {
        playlistAlbums[album.id] = [];
        playlistAlbums[album.id].push(track);
      }
    });

    const selectedTracks = Object.entries(playlistAlbums).map(
      ([albumId, tracks]) => {
        const albumRandomized = this.shuffleTracks(tracks);
        return albumRandomized.slice(0, numberOfTracks);
      },
    );

    return selectedTracks.flat();
  }

  filterTracksPerDaysSinceReleaseDate(
    tracks: SpotifyApi.PlaylistTrackObject[],
    daysSinceReleaseDate: number,
    limit: 'before' | 'after',
  ) {
    // config values arrive as strings
    daysSinceReleaseDate = Number(daysSinceReleaseDate);
    const date = new Date();
    const recentTracks = tracks.filter((track) => {
      const trackReleaseDate = new Date(track.track.album.release_date);
      const daysSinceRelease = Math.floor(
        (date.getTime() - trackReleaseDate.getTime()) / (1000 * 60 * 60 * 24),
      );

      if (limit === 'before') {
        if (daysSinceRelease <= daysSinceReleaseDate) {
          return track;
        }
      }
      if (limit === 'after') {
        if (daysSinceRelease > daysSinceReleaseDate) {
          return track;
        }
      }
    });
    return recentTracks;
  }

  shuffleTracks(playlist: SpotifyApi.PlaylistTrackObject[]) {
    for (let i = playlist.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = playlist[i];
      playlist[i] = playlist[j];
      playlist[j] = temp;
    }
    return playlist;
  }

  async addTracksFromFavoritesAndReleases({
    catOneCompTracks,
    catTwoP1Tracks,
    catTwoP2Tracks,
    catTwoCompTracks,
    favoritesTracks,
    releasesTracks,
    numOfFavTracksToAddToCatOne,
  }: {
    catOneCompTracks: SpotifyApi.PlaylistTrackObject[];
    catTwoP1Tracks: SpotifyApi.PlaylistTrackObject[];
    catTwoP2Tracks: SpotifyApi.PlaylistTrackObject[];
    catTwoCompTracks: SpotifyApi.PlaylistTrackObject[];
    favoritesTracks: SpotifyApi.PlaylistTrackObject[];
    releasesTracks: SpotifyApi.PlaylistTrackObject[];
    numOfFavTracksToAddToCatOne: number;
  }) {
    // count tracks per artist for compilation + P1Cat2 + P2Cat2
    const compAndPromTracks = [
      ...catTwoCompTracks,
      ...catTwoP1Tracks,
      ...catTwoP2Tracks,
      ...catOneCompTracks,
    ];
    const [artistTrackCountWithCompAndProm] =
      this.createOrUpdateArtistTrackCount(compAndPromTracks);

    //add 55 favs to cat2
    const [artistTracksCountWithCat2Favs, favTracksToAddToCatTwo] =
      this.createOrUpdateArtistTrackCount(
        favoritesTracks,
        artistTrackCountWithCompAndProm,
        Number(this.config.get('TRACKS_FROM_FAVORITES_IN_CATEGORY_TWO')),
      );

    //add n favs to cat1
    const remainingFavTracks = favoritesTracks.filter(
      (track) => !favTracksToAddToCatTwo.includes(track),
    );
    const [artistTrackCountWithCat1Favs, favTracksToAddToCatOne] =
      this.createOrUpdateArtistTrackCount(
        remainingFavTracks,
        artistTracksCountWithCat2Favs,
        numOfFavTracksToAddToCatOne,
      );

    //add n releases to cat2
    const catTwoWithoutReleases = [
      ...catTwoP1Tracks,
      ...catTwoP2Tracks,
      ...catTwoCompTracks,
      ...favTracksToAddToCatTwo,
    ];
    const numOfReleasesToAddToCat2 = 330 - catTwoWithoutReleases.length;
    const [artistsTrackCountWithFullCat2, releasesTrackToAddToCatTwo] =
      this.createOrUpdateArtistTrackCount(
        releasesTracks,
        artistTrackCountWithCat1Favs,
        numOfReleasesToAddToCat2,
      );

    return {
      favTracksToAddToCatOne,
      favTracksToAddToCatTwo,
      releasesTrackToAddToCatTwo,
      artistsTrackCount: artistsTrackCountWithFullCat2,
    };
  }

  createOrUpdateArtistTrackCount(
    playlist: SpotifyApi.PlaylistTrackObject[],
    artistTrackCount?: ArtistTrackCount,
    counter?: number,
  ): [ArtistTrackCount, SpotifyApi.PlaylistTrackObject[]] {
    const newArtistsTrackCount: ArtistTrackCount = { ...artistTrackCount };
    const tracksToAdd: SpotifyApi.PlaylistTrackObject[] = [];
    const maxPointsPerArtist = Number(
      this.config.get('MAX_NUMBER_OF_POINTS_PER_ARTIST'),
    );
    // no counter = counting mode: every track is counted and returned,
    // the point cap only applies when selecting tracks to add
    const isSelecting = counter !== undefined;
    const target = isSelecting ? Math.max(0, counter) : playlist.length;

    for (let i = 0; i < playlist.length && tracksToAdd.length < target; i++) {
      const track = playlist[i];
      const artists = track.track.artists;
      const pointsPerArtist = artists.length > 1 ? 0.5 : 1;
      if (isSelecting) {
        const isUnderLimit = artists.every(
          (artist) =>
            !(newArtistsTrackCount[artist.id]?.points >= maxPointsPerArtist),
        );
        if (!isUnderLimit) {
          continue;
        }
      }
      for (const artist of artists) {
        if (!newArtistsTrackCount[artist.id]) {
          newArtistsTrackCount[artist.id] = {
            points: pointsPerArtist,
            name: artist.name,
          };
        } else {
          newArtistsTrackCount[artist.id].points += pointsPerArtist;
        }
      }
      tracksToAdd.push(track);
    }

    return [newArtistsTrackCount, tracksToAdd];
  }

  parseTrack(track: SpotifyApi.PlaylistTrackObject, fromPlaylist: string) {
    return {
      name: track.track.name,
      artists: track.track.artists,
      releaseDate: track.track.album.release_date,
      fromPlaylist,
    };
  }
}
