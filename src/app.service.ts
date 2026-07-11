import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';

import { PlaylistService } from './Playlist/playlist.service';
import { SpotifyAPIService } from './SpotifyAPI/spotifyApi.service';

const REQUIRED_CONFIG_KEYS = [
  'CLIENT_ID',
  'CLIENT_SECRET',
  'ACCESS_TOKEN',
  'REFRESH_TOKEN',
  // SPOTIFY_USER_ID intentionally not required: only read by
  // getUserPlaylists(), which the daily cron flow never calls
  'MAIN_PLAYLIST_ID',
  'PROMOTION_ONE_PLAYLIST_ID',
  'PROMOTION_TWO_PLAYLIST_ID',
  'COMPILATION_PLAYLIST_ID',
  'FAVORITES_PLAYLIST_ID',
  'RELEASES_PLAYLIST_ID',
  'TEMPORARY_PLAYLIST_ID',
  'DAYS_IN_FIRST_CATEGORY_FOR_PROMOTION_ONE',
  'DAYS_IN_FIRST_CATEGORY_FOR_PROMOTION_TWO',
  'DAYS_IN_FIRST_CATEGORY_FOR_COMPILATION',
  'TRACKS_FROM_FAVORITES_IN_CATEGORY_TWO',
  'MAX_NUMBER_OF_POINTS_PER_ARTIST',
];

@Injectable()
export class AppService implements OnModuleInit {
  @Inject(ConfigService)
  public config: ConfigService;
  private isRunning = false;
  constructor(
    private readonly playlistService: PlaylistService,
    private spotifyApiService: SpotifyAPIService,
  ) {}

  onModuleInit() {
    // fail fast at boot: a missing env var would otherwise surface as
    // empty categories and a failing run at 3AM
    const missingKeys = REQUIRED_CONFIG_KEYS.filter(
      (key) => this.config.get(key) === undefined,
    );
    if (missingKeys.length > 0) {
      throw new Error(
        `Missing required config variables: ${missingKeys.join(', ')}`,
      );
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async startProcess() {
    if (this.isRunning) {
      console.log('Previous process still running, skipping this run');
      return;
    }
    this.isRunning = true;
    try {
      await this.runProcess();
    } finally {
      this.isRunning = false;
    }
  }

  private async runProcess(numOfRetrys = 0) {
    console.log(`Start Process`);
    try {
      this.spotifyApiService.initClient();
      const promotionOnePlaylistId = this.config.get(
        'PROMOTION_ONE_PLAYLIST_ID',
      );
      const promotionTwoPlaylistId = this.config.get(
        'PROMOTION_TWO_PLAYLIST_ID',
      );
      const compilationPlaylistId = this.config.get('COMPILATION_PLAYLIST_ID');
      const favoritesPlaylistId = this.config.get('FAVORITES_PLAYLIST_ID');
      const releasesPlaylistId = this.config.get('RELEASES_PLAYLIST_ID');
      const temporaryPlaylistId = this.config.get('TEMPORARY_PLAYLIST_ID');

      const promotionOneTracks = await this.playlistService.getPlaylistTracks(
        promotionOnePlaylistId,
      );
      const promotionTwoTracks = await this.playlistService.getPlaylistTracks(
        promotionTwoPlaylistId,
      );
      const compilationTracks = await this.playlistService.getPlaylistTracks(
        compilationPlaylistId,
      );
      const favoritesTracks = await this.playlistService.getPlaylistTracks(
        favoritesPlaylistId,
      );
      const releasesTracks = await this.playlistService.getPlaylistTracks(
        releasesPlaylistId,
      );
      const temporaryTracks = await this.playlistService.getPlaylistTracks(
        temporaryPlaylistId,
      );

      await this.playlistService.organizePlaylist(
        promotionOneTracks,
        promotionTwoTracks,
        compilationTracks,
        favoritesTracks,
        releasesTracks.filter(
          (track) =>
            new Date(track.track.album.release_date).getTime() <
            new Date('2022-05-21').getTime(),
        ),
        temporaryTracks,
      );
    } catch (error) {
      numOfRetrys++;
      console.log(error.message);
      if (numOfRetrys < 10) {
        await this.runProcess(numOfRetrys);
      } else {
        // log instead of throwing: an unhandled rejection from the cron
        // context would crash the whole process
        console.error(
          `Process failed after ${numOfRetrys} attempts: ${error.message}`,
        );
      }
    }
  }
}
